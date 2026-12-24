-- Phase 8b: one upload becomes one post, so each member's photographs read as one story with its caption said once.
-- SRP: one change, applied or undone as one unit, so no photograph is ever left without a post; splitting it would allow that.
--
-- WHAT IS NEW.
--   posts            who added it, the caption, batch year, house, occasion, when, and when it was removed. post_key is the
--                    phone's own key for one upload, unique per uploader, so a retry never makes a second post. Row security
--                    is on and forced. A member reads a post only while they can read one of its photographs (or it is their
--                    own), so holding, blocking and removing stay decided in one place: can_read_photo. Members write
--                    nothing here directly, and visitors and the server's key hold nothing at all.
--   photos.post_id, photos.position   the post a photograph is in, and its place in it. (post_id, uploader_id) points at the
--                    post's own (id, uploader_id), so a photograph can never be in somebody else's post.
--   photo_joins_post trigger, as the owner: a new photograph takes its post's batch, house and occasion, and a post takes at
--                    most 20. One sent without a post (the app running before this phase) gets a post of its own.
--   photo_leaves_post trigger, as the owner: removing the last photograph of a post removes the post.
--   join_post        members only: makes the member's post for a key, or finds it. Null when that post has been removed.
--   remove_post      members only: the member's own post, or any for an admin, with every photograph in it.
--   feed_posts       members only, as the caller: a page of posts (up to 24), newest first, each with its first 2
--                    photographs, how many this member may see, and the names tagged across it. With p_post_id: one post with
--                    all its photographs. No school number leaves it.
--   shared_posts     the server only: the same for a live batch family link, clear photographs only, and no member's name.
--
-- WHAT CHANGES. feed_photos and held_photos read the caption from the post. Nothing else about them does.
--
-- PHOTOGRAPHS ALREADY THERE. One member's photographs with the same batch, house, occasion and caption, added within 10
-- minutes of the first of them, share a post (at most 20). Every other photograph gets its own. Removed ones are grouped
-- apart, in posts that are removed too. No row is deleted, photos.occasion_note is left as it was, and updated_at does not
-- move (it is the version in every picture's address). The pre-check prints this grouping, from the same query.
--
-- APPLY ORDER. supabase/checks/20261224120000_posts.pre.sql, this file in one transaction, then
-- supabase/checks/20261224120000_posts.post.sql; then merge and deploy. The app running before this phase keeps working.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261224120000_posts.down.sql.

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid not null references public.profiles (id) on delete cascade,
  post_key uuid,
  caption text,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null,
  constraint posts_caption check (caption is null or char_length(caption) <= 160),
  constraint posts_batch_year check (batch_year is null or batch_year between 1961 and 2100),
  constraint posts_uploader_post_key_key unique (uploader_id, post_key),
  constraint posts_id_uploader_key unique (id, uploader_id)
);

create index if not exists posts_feed_idx on public.posts (created_at desc, id desc) where deleted_at is null;
create index if not exists posts_batch_feed_idx on public.posts (batch_year, created_at desc, id desc) where deleted_at is null;
create index if not exists posts_house_feed_idx on public.posts (house, created_at desc, id desc) where deleted_at is null;
create index if not exists posts_occasion_feed_idx on public.posts (occasion, created_at desc, id desc) where deleted_at is null;
-- Removed posts too: join_post counts a member's newest posts with it.
create index if not exists posts_uploader_feed_idx on public.posts (uploader_id, created_at desc, id desc);

alter table public.photos add column if not exists post_id uuid;
alter table public.photos add column if not exists position smallint not null default 0;
alter table public.photos
  drop constraint if exists photos_position,
  add constraint photos_position check (position >= 0),
  drop constraint if exists photos_post_fkey,
  add constraint photos_post_fkey foreign key (post_id, uploader_id) references public.posts (id, uploader_id) on delete cascade;
create index if not exists photos_post_idx on public.photos (post_id, position);
create index if not exists photos_decade_post_idx on public.photos (decade, post_id) where deleted_at is null;

-- The photographs already there. The version trigger rests meanwhile, so no picture's address changes.
alter table public.photos disable trigger photos_touch_updated_at;
with recursive listed as (
  select p.id, p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), '') as caption, p.created_at,
         p.deleted_at, p.deleted_by,
         dense_rank() over (order by p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), ''), p.deleted_at is null) as pile,
         row_number() over (partition by p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), ''), p.deleted_at is null
                            order by p.created_at, p.id) as turn
  from public.photos p
  where p.post_id is null
),
walked as (
  select l.id, l.pile, l.turn, l.id as first_id, l.created_at as started, 0 as place from listed l where l.turn = 1
  union all
  select l.id, l.pile, l.turn,
         case when joins.yes then w.first_id else l.id end,
         case when joins.yes then w.started else l.created_at end,
         case when joins.yes then w.place + 1 else 0 end
  from walked w
  join listed l on l.pile = w.pile and l.turn = w.turn + 1
  cross join lateral (select l.created_at <= w.started + interval '10 minutes' and w.place + 1 < 20 as yes) joins
),
keyed as materialized (
  select first_id, gen_random_uuid() as post_id from walked where place = 0
),
made as (
  insert into public.posts (id, uploader_id, caption, batch_year, house, occasion, created_at, deleted_at, deleted_by)
  select k.post_id, l.uploader_id, l.caption, l.batch_year, l.house, l.occasion, l.created_at,
         (select max(each.deleted_at) from walked w join listed each on each.id = w.id where w.first_id = k.first_id), l.deleted_by
  from keyed k join listed l on l.id = k.first_id
)
update public.photos p
set post_id = k.post_id, position = w.place
from walked w join keyed k on k.first_id = w.first_id
where p.id = w.id;
alter table public.photos enable trigger photos_touch_updated_at;

alter table public.posts enable row level security;
alter table public.posts force row level security;

drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts
for select to authenticated
using (
  deleted_at is null
  and (select public.is_vouched())
  and (
    uploader_id = (select auth.uid())
    or exists (select 1 from public.photos p where p.post_id = posts.id and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at))
  )
);

revoke all on table public.posts from public, anon, authenticated, service_role;
grant select (id, uploader_id, caption, batch_year, house, occasion, created_at, deleted_at) on table public.posts to authenticated;
grant select (post_id, position), insert (post_id, position) on table public.photos to authenticated;

create or replace function public.photo_joins_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts;
begin
  if new.post_id is null then
    insert into public.posts (uploader_id, caption, batch_year, house, occasion, created_at)
    values (new.uploader_id, nullif(btrim(new.occasion_note), ''), new.batch_year, new.house, new.occasion, new.created_at)
    returning id into new.post_id;
    new.position := 0;
    return new;
  end if;

  -- One photograph at a time per post, so two arriving together cannot both be the last that fits.
  select * into v_post from public.posts where id = new.post_id for update;
  if v_post.uploader_id is distinct from new.uploader_id or v_post.deleted_at is not null then
    raise exception 'this post cannot take the photograph' using errcode = '42501';
  end if;
  if (select count(*) from public.photos p where p.post_id = new.post_id and p.deleted_at is null) >= 20 then
    raise exception 'this post is full' using errcode = 'P4291';
  end if;
  new.batch_year := v_post.batch_year;
  new.house := v_post.house;
  new.occasion := v_post.occasion;
  new.occasion_note := null;
  return new;
end;
$$;

create or replace function public.photo_leaves_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One removal at a time per post, so the last two going together still take the post with them.
  perform 1 from public.posts where id = new.post_id for update;
  update public.posts
  set deleted_at = new.deleted_at, deleted_by = new.deleted_by
  where id = new.post_id
    and deleted_at is null
    and not exists (select 1 from public.photos p where p.post_id = new.post_id and p.deleted_at is null);
  return null;
end;
$$;

revoke all on function public.photo_joins_post() from public, anon, authenticated, service_role;
revoke all on function public.photo_leaves_post() from public, anon, authenticated, service_role;

drop trigger if exists photos_join_post on public.photos;
create trigger photos_join_post
before insert on public.photos
for each row execute function public.photo_joins_post();

drop trigger if exists photos_leave_post on public.photos;
create trigger photos_leave_post
after update of deleted_at on public.photos
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function public.photo_leaves_post();

create or replace function public.join_post(
  p_post_key uuid,
  p_caption text default null,
  p_batch_year integer default null,
  p_house public.photo_house default null,
  p_occasion public.occasion default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null or not (select public.is_vouched()) then
    raise exception 'only a member can add a post' using errcode = '42501';
  end if;
  if p_post_key is null then
    raise exception 'join_post: a key is needed' using errcode = '22023';
  end if;
  if not exists (select 1 from public.posts where uploader_id = v_member and post_key = p_post_key) then
    -- The same pace as photographs, so nobody can fill the table with posts that hold none.
    perform pg_advisory_xact_lock(hashtext('ajinkyans-post-burst'), hashtext(v_member::text));
    if (select count(*) from public.posts where uploader_id = v_member and created_at >= now() - interval '10 minutes') >= 40 then
      raise exception 'post burst limit reached' using errcode = 'P4290';
    end if;
    insert into public.posts (uploader_id, post_key, caption, batch_year, house, occasion)
    values (v_member, p_post_key, nullif(btrim(p_caption), ''), p_batch_year, p_house, p_occasion)
    on conflict (uploader_id, post_key) do nothing;
  end if;
  return (select id from public.posts where uploader_id = v_member and post_key = p_post_key and deleted_at is null);
end;
$$;

create or replace function public.remove_post(p_post_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
  v_removed uuid;
begin
  if v_member is null or not (select public.is_vouched()) then
    return null;
  end if;
  update public.posts
  set deleted_at = now(), deleted_by = v_member
  where id = p_post_id
    and deleted_at is null
    and (uploader_id = v_member or (select public.is_admin()))
  returning id into v_removed;
  update public.photos set deleted_at = now(), deleted_by = v_member where post_id = v_removed and deleted_at is null;
  return v_removed;
end;
$$;

revoke all on function public.join_post(uuid, text, integer, public.photo_house, public.occasion) from public, anon, service_role;
revoke all on function public.remove_post(uuid) from public, anon, service_role;
grant execute on function public.join_post(uuid, text, integer, public.photo_house, public.occasion) to authenticated;
grant execute on function public.remove_post(uuid) to authenticated;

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
stable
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

revoke all on function public.feed_posts(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid)
  from public, anon, service_role;
grant execute on function public.feed_posts(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid)
  to authenticated;

-- A post's batch is its photographs' batch, so this pages the link's batch by its index. Which photographs a family link
-- shows is share_link_photos' rule (in the batch, clear, not removed), and posts.integration.test.ts holds the two together.
create or replace function public.shared_posts(
  p_token_hash text,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24,
  p_post_id uuid default null
)
returns table (
  id uuid,
  caption text,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  created_at timestamptz,
  photo_count integer,
  photos jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 24 then
    raise exception 'shared_posts: limit must be between 1 and 24' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'shared_posts: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  with page as materialized (
    select o.id, o.caption, o.batch_year, o.house, o.occasion, o.created_at
    from public.share_link_live(p_token_hash) link
    join public.posts o on o.batch_year = link.batch_year
    where o.deleted_at is null
      and (p_post_id is null or o.id = p_post_id)
      and (p_cursor_id is null or (o.created_at, o.id) < (p_cursor_created_at, p_cursor_id))
      and exists (select 1 from public.photos p where p.post_id = o.id and p.deleted_at is null and p.moderation_status = 'clear')
    order by o.created_at desc, o.id desc
    limit p_limit
  ),
  seen as materialized (
    select p.id, p.post_id, p.capture_year, p.capture_on, p.updated_at, p.width, p.height,
           row_number() over (partition by p.post_id order by p.position, p.created_at, p.id) as place
    from page
    join public.photos p on p.post_id = page.id
    where p.deleted_at is null and p.moderation_status = 'clear'
  )
  select
    page.id, page.caption, page.batch_year, page.house, page.occasion, page.created_at,
    (select count(*)::integer from seen where seen.post_id = page.id),
    (
      select jsonb_agg(jsonb_build_object(
        'id', seen.id, 'capture_year', seen.capture_year, 'capture_on', seen.capture_on, 'updated_at', seen.updated_at,
        'width', seen.width, 'height', seen.height
      ) order by seen.place)
      from seen where seen.post_id = page.id and (p_post_id is not null or seen.place <= 2)
    )
  from page
  order by page.created_at desc, page.id desc;
end;
$$;

revoke all on function public.shared_posts(text, timestamptz, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.shared_posts(text, timestamptz, uuid, integer, uuid) to service_role;

-- As they were in 20261222120000_one_call_per_screen.sql, but for the caption, which now comes from the post.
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
    o.caption,
    p.moderation_status,
    p.created_at,
    p.updated_at,
    p.width,
    p.height
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  left join public.posts o on o.id = p.post_id
  where p.deleted_at is null
    and p.moderation_status <> 'clear'
    and (select public.is_vouched())
    and (select public.is_admin())
  order by p.created_at asc, p.id asc;
$$;
