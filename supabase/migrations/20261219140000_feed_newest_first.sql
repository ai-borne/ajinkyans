-- Phase 5 of docs/plans/social-redesign.md: the Feed and Batch list the newest posted photographs first.
--
-- WHAT CHANGES.
--   feed_photos   new. The same arguments as search_photos without the capture-date cursor, the same columns, the same
--                 filters and the same visibility (it runs as the caller, so the photos row rules and can_read_photo
--                 decide), ordered by created_at desc, id desc and paged by those two values. A page is 1 to 48
--                 photographs; anything else is refused, so one call can never read the whole archive. A cursor is
--                 both values or neither. Granted to authenticated only.
--   photos_feed_order_idx  new, on (created_at desc, id desc) over photographs not removed, for that order.
--
-- WHAT DOES NOT CHANGE. No row is touched. search_photos and photos_capture_order_idx stay, because the app running
-- when this is applied still calls search_photos; Phase 8's migration drops them once nothing does. glance_photos keeps
-- its order.
--
-- APPLY ORDER. Run supabase/checks/20261219140000_feed_newest_first.pre.sql, then this file in one go in the SQL
-- editor, then the post-check. Then merge and deploy the app that calls feed_photos. Safe to run twice.
-- Undo: roll the app back first, then supabase/rollbacks/20261219140000_feed_newest_first.down.sql.

create index if not exists photos_feed_order_idx
on public.photos (created_at desc, id desc)
where deleted_at is null;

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
