-- Speed fix 2 (audit S2, docs/audits/speed-and-flow-audit.md): each screen reads its data in ONE database call.
-- SRP: one change, applied or undone as one unit, so no screen is ever left reading a half-changed set of functions; splitting it would allow that.
--
-- WHY. Since the database moved to Mumbai every call costs about 60 ms, and several screens still made three or four of
-- them one after another: the Feed asked for its photographs, then for their sizes and versions, then for their likes;
-- Me asked four times; the bell twice; Settings' blocked list twice; a photograph's page three times; and every member
-- page read the profile, the vouching flag and the unread count separately.
--
-- WHAT CHANGES.
--   feed_photos     dropped and made again with two more optional arguments and six more columns. It still runs as the
--                   caller, so the same row rules and can_read_photo decide who sees what, and it still pages by
--                   (created_at, id) with 1 to 48 photographs a page. The old eight-argument call (the app running
--                   today) resolves to it unchanged and ignores the new columns.
--                     p_uploader   only that member's photographs. Me asks for the member's own with it.
--                     p_photo_id   only that photograph. A photograph's own page asks for it with it.
--                     updated_at, width, height, moderation_status   what withPhotoVersions read in a second call.
--                     like_count, liked_by_me   from photo_like_summary, the one rule for counting likes, so a card
--                                  and the like button can never disagree. It is called once for the page.
--   held_photos     dropped and made again with updated_at, width and height (admins only, as before). It also runs
--                   with an empty search_path now, and the server's key no longer holds a right to call it (only
--                   members did in practice: it returns nothing unless the caller is an admin).
--   viewer_context  new. The signed-in member's own profile (null when they have none yet), the vouching flag and the
--                   number of unread notices of the kinds asked for, in one row. Runs as the caller.
--   notices_page    new. The member's own notices of the kinds asked for, newest first, up to 50, each with its actor's
--                   name and whether its photograph can still be opened. Runs as the caller, so a notice from someone
--                   the member blocked stays hidden, as it does today.
--   blocked_members new. The member's own blocks, newest first, each with a name, paged by (blocked_at, member_id).
--   photos_uploader_feed_idx     new, on (uploader_id, created_at desc, id desc) over photographs not removed, for p_uploader.
--   notifications_unread_idx     new, on (user_id, kind) over unread notices, for the bell's number.
--
-- WHAT DOES NOT CHANGE. No row, no table, no right on any table, column or sequence, no other function. Every new or
-- remade function can be called by members alone: not visitors, not the server's key. None is security definer; the
-- only definer function they reach is photo_like_summary and vouching_enabled, which already exist unchanged.
--
-- APPLY ORDER. Run supabase/checks/20261222120000_one_call_per_screen.pre.sql, then this file in one go in the SQL
-- editor, then supabase/checks/20261222120000_one_call_per_screen.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Then merge and deploy the app that calls these. The app running before this one keeps working with it.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261222120000_one_call_per_screen.down.sql.

create index if not exists photos_uploader_feed_idx
on public.photos (uploader_id, created_at desc, id desc)
where deleted_at is null;

create index if not exists notifications_unread_idx
on public.notifications (user_id, kind)
where read_at is null;

drop function if exists public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer);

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

revoke all on function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid)
  from public, anon, service_role;
grant execute on function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer, uuid, uuid)
  to authenticated;

-- The review list: admins only, with what withPhotoVersions read in a second call.
drop function if exists public.held_photos();

create function public.held_photos()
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

revoke all on function public.held_photos() from public, anon, service_role;
grant execute on function public.held_photos() to authenticated;

-- The member's own profile (as one JSON value, null when there is none yet), the vouching flag, and the unread notices of
-- the kinds asked for. At most 20 kinds, so the list can never be used to make a large request.
create or replace function public.viewer_context(p_kinds text[] default '{}')
returns table (profile jsonb, vouching boolean, unread integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_kinds is null or cardinality(p_kinds) > 20 then
    raise exception 'viewer_context: at most 20 notice kinds' using errcode = '22023';
  end if;

  return query
  select
    (select to_jsonb(own) from public.profiles own where own.id = (select auth.uid())),
    public.vouching_enabled(),
    (
      select count(*)::integer
      from public.notifications n
      where n.user_id = (select auth.uid())
        and n.kind = any (p_kinds)
        and n.read_at is null
    );
end;
$$;

revoke all on function public.viewer_context(text[]) from public, anon, service_role;
grant execute on function public.viewer_context(text[]) to authenticated;

-- The bell: the member's own notices of the kinds asked for, newest first.
create or replace function public.notices_page(p_kinds text[], p_limit integer default 50)
returns table (
  id uuid,
  user_id uuid,
  kind text,
  photo_id uuid,
  school_number text,
  actor_id uuid,
  read_at timestamptz,
  email_status text,
  created_at timestamptz,
  actor_username text,
  photo_openable boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_kinds is null or cardinality(p_kinds) > 20 then
    raise exception 'notices_page: at most 20 notice kinds' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'notices_page: limit must be between 1 and 50' using errcode = '22023';
  end if;

  return query
  select
    n.id,
    n.user_id,
    n.kind,
    n.photo_id,
    n.school_number,
    n.actor_id,
    n.read_at,
    n.email_status,
    n.created_at,
    actor.username,
    case
      when n.photo_id is null then null
      else exists (select 1 from public.photos ph where ph.id = n.photo_id)
    end
  from public.notifications n
  left join public.profiles actor on actor.id = n.actor_id
  where n.user_id = (select auth.uid())
    and n.kind = any (p_kinds)
  order by n.created_at desc, n.id desc
  limit p_limit;
end;
$$;

revoke all on function public.notices_page(text[], integer) from public, anon, service_role;
grant execute on function public.notices_page(text[], integer) to authenticated;

-- Settings' blocked list: only the caller's own blocks. Nobody can learn who blocked them.
create or replace function public.blocked_members(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 100
)
returns table (member_id uuid, blocked_at timestamptz, username text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'blocked_members: limit must be between 1 and 100' using errcode = '22023';
  end if;
  if (p_before_created_at is null) <> (p_before_id is null) then
    raise exception 'blocked_members: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  select b.blocked_id, b.created_at, blocked.username
  from public.member_blocks b
  left join public.profiles blocked on blocked.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
    and (p_before_id is null or (b.created_at, b.blocked_id) < (p_before_created_at, p_before_id))
  order by b.created_at desc, b.blocked_id desc
  limit p_limit;
end;
$$;

revoke all on function public.blocked_members(timestamptz, uuid, integer) from public, anon, service_role;
grant execute on function public.blocked_members(timestamptz, uuid, integer) to authenticated;
