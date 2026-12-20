-- Phase 11 of docs/plans/social-redesign.md, as revised by Sunil on 20 December 2026: family links last 72 hours, and only
-- a batch can be shared. Builds on 20261220120000_share_links.sql (Phase 10), which must be applied first.
--
-- WHY. Sunil's decisions of 20 December 2026: a photograph is sent as itself (no link); a batch album is shared with a
-- family link that ends 72 hours after it is made; there is no whole-archive link and no member's-photographs link, and
-- the database refuses them, not only the screen; nobody can extend a link (sharing again makes a fresh one); links that
-- already exist, the whole-archive family link included, get 72 hours from when this is applied, not an immediate end.
--
-- WHAT CHANGES.
--   share_links.expires_at   new, never empty: 72 hours after the link is made. Links already made get 72 hours from now.
--   share_link_new()         new trigger, before each new link: only kind 'batch'; the made, ending and revoked times are
--                            set here whatever the writer sends; at most 20 live links per member at once.
--   refuse_link_extension()  new trigger, on both kinds of link: a link's end may move earlier, never later.
--   share_links_live_once_idx  dropped: sharing the same batch again makes a fresh link with its own 72 hours.
--   share_link_live(text)    the one private "is this link live" rule also needs the end in the future: expired = revoked.
--   share_link_photos(text)  new, private: the clear, not removed photographs a live link shows. shared_photos (same answer
--                            and paging as Phase 10) and share_link_shows both read it, so the rule is written once.
--   share_link_shows(text, uuid)  new, service role only: whether a live link shows this photograph (the image route).
--   archive_glance.expires_at  new, never empty: the whole-archive link already sent gets 72 hours from now, and
--                            glance_photos lists nothing once it has ended. The service role may only read archive_glance.
--
-- WHAT DOES NOT CHANGE. No photograph, profile or link is added, removed or revoked. The share_kind type keeps its four
-- kinds, so a link made before this keeps working until its own end. share_link_header is unchanged (it already reads
-- share_link_live). glance_guesses is unchanged.
--
-- APPLY ORDER. Run supabase/checks/20261220140000_share_link_expiry.pre.sql, then this file in one go in the SQL editor,
-- then supabase/checks/20261220140000_share_link_expiry.post.sql. Apply it BEFORE merging Phase 11: the new app writes
-- and reads expires_at. Safe to run twice.
-- Undo: supabase/rollbacks/20261220140000_share_link_expiry.down.sql (roll the app back to before Phase 11 first).

alter table public.share_links add column if not exists expires_at timestamptz;
update public.share_links set expires_at = now() + interval '72 hours' where expires_at is null;
alter table public.share_links alter column expires_at set default (now() + interval '72 hours');
alter table public.share_links alter column expires_at set not null;

alter table public.archive_glance add column if not exists expires_at timestamptz;
update public.archive_glance set expires_at = now() + interval '72 hours' where expires_at is null;
alter table public.archive_glance alter column expires_at set default (now() + interval '72 hours');
alter table public.archive_glance alter column expires_at set not null;

drop index if exists public.share_links_live_once_idx;
create index if not exists share_links_live_by_member_idx on public.share_links (created_by, expires_at) where revoked_at is null;

create or replace function public.share_link_new()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.kind is distinct from 'batch' then
    raise exception 'share_links: only a batch can be shared' using errcode = '23514';
  end if;
  new.created_at := now();
  new.expires_at := now() + interval '72 hours';
  new.revoked_at := null;
  -- One member's new links are counted one at a time, so two at once cannot both slip under the cap.
  perform pg_advisory_xact_lock(hashtextextended('share_links|' || new.created_by::text, 0));
  if (
    select count(*) from public.share_links l
    where l.created_by = new.created_by and l.revoked_at is null and l.expires_at > now()
  ) >= 20 then
    raise exception 'share_links: too many live links for one member' using errcode = '53400';
  end if;
  return new;
end;
$$;

create or replace function public.refuse_link_extension()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.expires_at > old.expires_at then
    raise exception 'a family link cannot be extended' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists share_links_new on public.share_links;
create trigger share_links_new before insert on public.share_links
for each row execute function public.share_link_new();
drop trigger if exists share_links_no_extension on public.share_links;
create trigger share_links_no_extension before update of expires_at on public.share_links
for each row execute function public.refuse_link_extension();
drop trigger if exists archive_glance_no_extension on public.archive_glance;
create trigger archive_glance_no_extension before update of expires_at on public.archive_glance
for each row execute function public.refuse_link_extension();

create or replace function public.share_link_live(p_token_hash text)
returns table (kind public.share_kind, photo_id uuid, batch_year integer, created_by uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.kind, l.photo_id, l.batch_year, l.created_by
  from public.share_links l
  join public.profiles sharer on sharer.id = l.created_by
  where l.token_hash = p_token_hash
    and l.revoked_at is null
    and l.expires_at > now()
    and (sharer.status = 'vouched' or not public.vouching_enabled());
$$;

create or replace function public.share_link_photos(p_token_hash text)
returns setof public.photos
language sql
stable
security invoker
set search_path = ''
as $$
  select p.*
  from public.share_link_live(p_token_hash) link
  join public.photos p on (
    (link.kind = 'photo' and p.id = link.photo_id)
    or (link.kind = 'batch' and p.batch_year = link.batch_year)
    or (link.kind = 'member' and p.uploader_id = link.created_by)
    or link.kind = 'archive'
  )
  where p.deleted_at is null
    and p.moderation_status = 'clear';
$$;

create or replace function public.shared_photos(
  p_token_hash text,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 48 then
    raise exception 'shared_photos: limit must be between 1 and 48' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'shared_photos: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    uploader.username,
    p.capture_year,
    p.capture_on,
    p.decade,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.created_at,
    coalesce(
      (
        select array_agg(tagged.username order by tagged.username)
        from public.photo_tags t
        join public.profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    )
  from public.share_link_photos(p_token_hash) p
  join public.profiles uploader on uploader.id = p.uploader_id
  where p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id)
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;

create or replace function public.share_link_shows(p_token_hash text, p_photo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.share_link_photos(p_token_hash) p where p.id = p_photo_id);
$$;

create or replace function public.glance_photos(
  p_token_hash text,
  p_cursor_capture_on date default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    uploader.school_number,
    p.capture_year,
    p.capture_on,
    p.decade,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.created_at,
    coalesce(
      (
        select array_agg(tagged.username order by tagged.username)
        from public.photo_tags t
        join public.profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    ) as tagged_usernames
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  where exists (
    select 1 from public.archive_glance g where g.token_hash = p_token_hash and g.expires_at > now()
  )
    and p.deleted_at is null
    and p.moderation_status = 'clear'
    and (
      p_cursor_id is null
      or (
        p_cursor_capture_on is not null
        and (
          p.capture_on > p_cursor_capture_on
          or (
            p.capture_on = p_cursor_capture_on
            and (
              p.created_at > p_cursor_created_at
              or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
            )
          )
          or p.capture_on is null
        )
      )
      or (
        p_cursor_capture_on is null
        and p.capture_on is null
        and (
          p.created_at > p_cursor_created_at
          or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
        )
      )
    )
  order by p.capture_on asc nulls last, p.created_at asc, p.id asc
  limit least(coalesce(p_limit, 24), 48);
$$;

revoke all on function public.share_link_new() from public, anon, authenticated, service_role;
revoke all on function public.refuse_link_extension() from public, anon, authenticated, service_role;
revoke all on function public.share_link_photos(text) from public, anon, authenticated, service_role;
revoke all on function public.share_link_shows(text, uuid) from public, anon, authenticated;
grant execute on function public.share_link_shows(text, uuid) to service_role;
revoke insert, update on table public.archive_glance from service_role;
