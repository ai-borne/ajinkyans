-- Undo 20261220140000_share_link_expiry.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first, to a version before Phase 11 (the first that writes or reads expires_at).
-- Links have no end again after this, so no ended link may come back: every share link already over is revoked, and so
-- is every live one but the newest per member and target (the one-live-link rule returns). The whole-archive family link
-- is removed if its time was up (the old app can then make a new one, as before Phase 11); if it still had time, it keeps
-- working. The server may add and replace the whole-archive link again. Photographs are not touched. Run it in one go in
-- the SQL editor. Safe to run twice.

drop trigger if exists archive_glance_no_extension on public.archive_glance;
drop trigger if exists share_links_no_extension on public.share_links;
drop trigger if exists share_links_new on public.share_links;
drop function if exists public.refuse_link_extension();
drop function if exists public.share_link_new();
drop function if exists public.share_link_shows(text, uuid);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'share_links' and column_name = 'expires_at'
  ) then
    update public.share_links set revoked_at = now() where revoked_at is null and expires_at <= now();
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'archive_glance' and column_name = 'expires_at'
  ) then
    delete from public.archive_glance where expires_at <= now();
  end if;
end;
$$;

update public.share_links l set revoked_at = now()
where l.revoked_at is null
  and exists (
    select 1 from public.share_links n
    where n.revoked_at is null
      and n.created_by = l.created_by
      and n.kind = l.kind
      and n.photo_id is not distinct from l.photo_id
      and n.batch_year is not distinct from l.batch_year
      and (n.created_at, n.id) > (l.created_at, l.id)
  );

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
  from public.share_link_live(p_token_hash) link
  join public.photos p on (
    (link.kind = 'photo' and p.id = link.photo_id)
    or (link.kind = 'batch' and p.batch_year = link.batch_year)
    or (link.kind = 'member' and p.uploader_id = link.created_by)
    or link.kind = 'archive'
  )
  join public.profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and p.moderation_status = 'clear'
    and (p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id))
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;

drop function if exists public.share_link_photos(text);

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
    and (sharer.status = 'vouched' or not public.vouching_enabled());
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
    select 1 from public.archive_glance g where g.token_hash = p_token_hash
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

drop index if exists public.share_links_live_by_member_idx;
create unique index if not exists share_links_live_once_idx
on public.share_links (created_by, kind, photo_id, batch_year) nulls not distinct
where revoked_at is null;

alter table public.share_links drop column if exists expires_at;
alter table public.archive_glance drop column if exists expires_at;

grant insert, update on table public.archive_glance to service_role;
