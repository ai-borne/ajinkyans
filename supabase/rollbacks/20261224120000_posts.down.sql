-- Undo 20261224120000_posts.sql. Not a migration: the Supabase CLI never applies this folder.
-- If 20261224200000_remove_photo_captions.sql has been applied, undo that first.
-- Roll the app back first. Each caption goes back onto its photographs that have none, so nothing a member wrote is lost, and
-- no picture's address changes. Which photographs were added together is lost. Safe to run twice.

drop function if exists public.shared_posts(text, timestamptz, uuid, integer, uuid);
drop function if exists public.feed_posts(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid);
drop function if exists public.remove_post(uuid);
drop function if exists public.join_post(uuid, text, integer, public.photo_house, public.occasion);
drop trigger if exists photos_leave_post on public.photos;
drop trigger if exists photos_join_post on public.photos;
drop function if exists public.photo_leaves_post();
drop function if exists public.photo_joins_post();

create or replace function public.feed_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house public.photo_house default null,
  p_occasion public.occasion default null,
  p_school_number text default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24,
  p_uploader uuid default null,
  p_photo_id uuid default null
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
  tagged_usernames text[],
  updated_at timestamptz,
  width integer,
  height integer,
  moderation_status public.moderation_status,
  like_count integer,
  liked_by_me boolean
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
  with page as (
    select
      p.id,
      p.uploader_id,
      uploader.username as uploader_username,
      uploader.school_number as uploader_school_number,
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
      ) as tagged_usernames,
      p.updated_at,
      p.width,
      p.height,
      p.moderation_status
    from public.photos p
    join public.profiles uploader on uploader.id = p.uploader_id
    where p.deleted_at is null
      and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
      and (p_photo_id is null or p.id = p_photo_id)
      and (p_uploader is null or p.uploader_id = p_uploader)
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
    limit p_limit
  )
  select
    page.id,
    page.uploader_id,
    page.uploader_username,
    page.uploader_school_number,
    page.capture_year,
    page.capture_on,
    page.decade,
    page.batch_year,
    page.house,
    page.occasion,
    page.occasion_note,
    page.created_at,
    page.tagged_usernames,
    page.updated_at,
    page.width,
    page.height,
    page.moderation_status,
    coalesce(likes.like_count, 0),
    coalesce(likes.liked_by_me, false)
  from page
  left join public.photo_like_summary((select coalesce(array_agg(shown.id), '{}'::uuid[]) from page shown)) likes
    on likes.photo_id = page.id
  order by page.created_at desc, page.id desc;
end;
$$;

create or replace function public.held_photos()
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  moderation_status public.moderation_status,
  created_at timestamptz,
  updated_at timestamptz,
  width integer,
  height integer
)
language sql
stable
security invoker
set search_path = ''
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
    p.created_at,
    p.updated_at,
    p.width,
    p.height
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and p.moderation_status <> 'clear'
    and (select public.is_vouched())
    and (select public.is_admin())
  order by p.created_at asc, p.id asc;
$$;

do $$
begin
  if to_regclass('public.posts') is not null then
    alter table public.photos disable trigger photos_touch_updated_at;
    update public.photos p set occasion_note = o.caption
    from public.posts o
    where o.id = p.post_id and p.occasion_note is null and o.caption is not null;
    alter table public.photos enable trigger photos_touch_updated_at;
  end if;
end;
$$;

drop index if exists public.photos_decade_post_idx;
drop index if exists public.photos_post_idx;
alter table public.photos
  drop constraint if exists photos_post_fkey,
  drop constraint if exists photos_position;
drop policy if exists posts_select on public.posts;
alter table public.photos drop column if exists post_id, drop column if exists position;
drop table if exists public.posts;
