-- Undo 20270103120000_tag_numbers.sql. Not a migration: the Supabase CLI never applies this folder.
-- The two lists leave out a tagged number that no member has, as they did. No row changes, and the app needs no change first.
-- Safe to run twice.

create or replace function public.feed_posts(
  p_batch integer default null,
  p_decade integer default null,
  p_house public.photo_house default null,
  p_occasion public.occasion default null,
  p_school_number text default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24,
  p_uploader uuid default null,
  p_post_id uuid default null
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  caption text,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  created_at timestamptz,
  photo_count integer,
  held boolean,
  tagged_usernames text[],
  photos jsonb
)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 24 then
    raise exception 'feed_posts: limit must be between 1 and 24' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'feed_posts: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  with page as materialized (
    select o.id, o.uploader_id, uploader.username, o.caption, o.batch_year, o.house, o.occasion, o.created_at
    from public.posts o
    join public.profiles uploader on uploader.id = o.uploader_id
    where o.deleted_at is null
      and (p_post_id is null or o.id = p_post_id)
      and (p_uploader is null or o.uploader_id = p_uploader)
      and (p_batch is null or o.batch_year = p_batch)
      and (p_house is null or o.house = p_house)
      and (p_occasion is null or o.occasion = p_occasion)
      and (p_cursor_id is null or (o.created_at, o.id) < (p_cursor_created_at, p_cursor_id))
      and exists (
        select 1 from public.photos p
        where p.post_id = o.id
          and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
          and (p_decade is null or p.decade = p_decade)
      )
      and (
        p_school_number is null
        or uploader.school_number = p_school_number
        or exists (
          select 1 from public.photos p
          join public.photo_tags t on t.photo_id = p.id
          where p.post_id = o.id
            and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
            and t.school_number = p_school_number
        )
      )
    order by o.created_at desc, o.id desc
    limit p_limit
  ),
  seen as materialized (
    select p.id, p.post_id, p.capture_year, p.capture_on, p.updated_at, p.width, p.height, p.moderation_status,
           row_number() over (partition by p.post_id order by p.position, p.created_at, p.id) as place,
           coalesce(
             (select array_agg(tagged.username order by tagged.username)
              from public.photo_tags t
              join public.profiles tagged on tagged.school_number = t.school_number
              where t.photo_id = p.id),
             '{}'::text[]
           ) as names
    from page
    join public.photos p on p.post_id = page.id
    where public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
  ),
  sent as materialized (
    select * from seen where p_post_id is not null or seen.place <= 2
  ),
  liked as (
    select * from public.photo_like_summary((select coalesce(array_agg(sent.id), '{}'::uuid[]) from sent))
  )
  select
    page.id, page.uploader_id, page.username, page.caption, page.batch_year, page.house, page.occasion, page.created_at,
    (select count(*)::integer from seen where seen.post_id = page.id),
    (select bool_or(seen.moderation_status <> 'clear') from seen where seen.post_id = page.id),
    coalesce(
      (select array_agg(distinct name order by name) from seen cross join lateral unnest(seen.names) name where seen.post_id = page.id),
      '{}'::text[]
    ),
    (
      select jsonb_agg(jsonb_build_object(
        'id', sent.id, 'capture_year', sent.capture_year, 'capture_on', sent.capture_on, 'updated_at', sent.updated_at,
        'width', sent.width, 'height', sent.height, 'moderation_status', sent.moderation_status, 'tagged_usernames', sent.names,
        'like_count', coalesce(liked.like_count, 0), 'liked_by_me', coalesce(liked.liked_by_me, false)
      ) order by sent.place)
      from sent left join liked on liked.photo_id = sent.id
      where sent.post_id = page.id
    )
  from page
  order by page.created_at desc, page.id desc;
end;
$$;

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
volatile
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
      o.caption as occasion_note,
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
    left join public.posts o on o.id = p.post_id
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
