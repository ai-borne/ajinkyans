-- Undo 20261222120000_one_call_per_screen.sql. Not a migration: the Supabase CLI never applies this folder.
-- SRP: one undo, run as one unit, so the two old functions are never left half restored; splitting it would allow that.
--
-- Roll the app back to before speed fix 2 first: the app on that branch calls viewer_context, notices_page and
-- blocked_members, and asks feed_photos for the new columns, so its pages would stop loading. This puts back the two
-- functions exactly as they were (feed_photos from 20261219140000, held_photos from 20261219120000, with the rights they
-- had) and drops the three new ones and the two new indexes. No row and no right on any table is touched.
-- Safe to run twice.

drop function if exists public.viewer_context(text[]);
drop function if exists public.notices_page(text[], integer);
drop function if exists public.blocked_members(timestamptz, uuid, integer);
drop index if exists public.photos_uploader_feed_idx;
drop index if exists public.notifications_unread_idx;

drop function if exists public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid);
drop function if exists public.held_photos();

create or replace function public.feed_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house public.photo_house default null,
  p_occasion public.occasion default null,
  p_school_number text default null,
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
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 48 then
    raise exception 'feed_photos: limit must be between 1 and 48' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'feed_photos: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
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
    )
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
    and (p_batch is null or p.batch_year = p_batch)
    and (p_decade is null or p.decade = p_decade)
    and (p_house is null or p.house = p_house)
    and (p_occasion is null or p.occasion = p_occasion)
    and (
      p_school_number is null
      or exists (
        select 1 from public.photo_tags t
        where t.photo_id = p.id and t.school_number = p_school_number
      )
      or uploader.school_number = p_school_number
    )
    and (p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id))
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;

revoke all on function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer)
  from public, anon, service_role;
grant execute on function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer)
  to authenticated;

-- As 20261219120000 left it: members and the server's key may call it (it returns nothing to anyone but an admin).
create or replace function public.held_photos()
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  moderation_status moderation_status,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    p.capture_year,
    p.capture_on,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.moderation_status,
    p.created_at
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and p.moderation_status <> 'clear'
    and (select is_vouched())
    and (select is_admin())
  order by p.created_at asc, p.id asc;
$$;

revoke all on function public.held_photos() from public, anon;
grant execute on function public.held_photos() to authenticated;
