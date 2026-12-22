-- Undo 20261224090000_remove_archive_link.sql. Not a migration: the Supabase CLI never applies this folder.
-- It puts back the empty archive_glance table with its rights and trigger, glance_photos, and the three functions as they
-- were. The old link's row is not brought back: that link had ended, and no new one can be made. To open /g/... again the
-- app must also be rolled back to before Speed fix 5. Safe to run twice.

create table if not exists public.archive_glance (
  id integer primary key check (id = 1),
  token_hash text not null check (char_length(token_hash) = 64 and token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles (id),
  rotated_at timestamptz,
  expires_at timestamptz not null default (now() + interval '72 hours')
);
alter table public.archive_glance enable row level security;
alter table public.archive_glance force row level security;
revoke all on table public.archive_glance from public, anon, authenticated, service_role;
grant select on table public.archive_glance to service_role;

drop trigger if exists archive_glance_no_extension on public.archive_glance;
create trigger archive_glance_no_extension before update of expires_at on public.archive_glance
for each row execute function public.refuse_link_extension();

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

revoke all on function public.glance_photos(text, date, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.glance_photos(text, date, timestamptz, uuid, integer) to service_role;

create or replace function public.guard_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heir uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-admins'));
  v_heir := public.other_admin(old.id);
  if old.role = 'admin' and v_heir is null then
    raise exception 'the last admin cannot delete their account' using errcode = 'P4030';
  end if;
  if v_heir is null then
    delete from public.archive_glance where created_by = old.id;
  else
    update public.archive_glance set created_by = v_heir, expires_at = least(expires_at, now()) where created_by = old.id;
  end if;
  return old;
end;
$$;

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
