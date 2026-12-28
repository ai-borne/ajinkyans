-- Other members are read through the app's own lists, a page at a time and at a member's pace; and the server can ask for counts of what
-- is unusual.
--
-- WHAT CHANGES.
--   may_read_members()        new (runs as its owner), asked once by the two row rules below. Yes for a member who may see the archive, inside
--                             one of the functions it names, and it counts that page. Past 600 pages in an hour it answers 429 (PT429).
--   profiles_select           a member's own row, and others' where may_read_members() says yes.
--   photo_tags_select         the tags a member made, and others' likewise.
--   reading_pace              new table, one row for each member: how many pages in their latest hour, and when they last passed 300. No
--                             right for anybody. It goes with the profile.
--   pending_members()         new: who waits to be confirmed, a page of at most 50, with only what that screen shows.
--   feed_posts, feed_photos, held_photos, notices_page, blocked_members   may write now (volatile), for the count. held_photos gives the
--                             100 that have waited longest. Nothing else in them.
--   unusual_activity()        new, for the server alone: three counts of the last 65 minutes, no name and no id.
--   Two indexes, so none of this reads a whole table.
-- WHAT DOES NOT CHANGE. No row. What the app shows a member. The rules on photographs, posts, likes, reports and blocks.
--
-- APPLY ORDER. While vouching is off, before the app that asks for the counts. Run supabase/checks/20270102140000_reading_pace.pre.sql,
-- then this file in the SQL editor, then supabase/checks/20270102140000_reading_pace.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Then open the Feed, a photograph and the notices.
-- Safe to run twice. Undo: supabase/rollbacks/20270102140000_reading_pace.down.sql.

create table if not exists public.reading_pace (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  hour timestamptz not null,
  pages integer not null,
  fast_at timestamptz
);
alter table public.reading_pace enable row level security;
revoke all on table public.reading_pace from public, anon, authenticated, service_role;
create index if not exists reading_pace_fast_idx on public.reading_pace (fast_at) where fast_at is not null;
create index if not exists profiles_pending_idx on public.profiles (created_at desc, id desc) where status = 'pending';

create or replace function public.may_read_members()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member constant uuid := (select auth.uid());
  v_hour constant timestamptz := date_trunc('hour', now());
  v_pages integer;
begin
  if coalesce(current_setting('request.path', true), '')
       !~ '(^|/)rpc/(blocked_members|feed_photos|feed_posts|held_photos|notices_page|pending_members)$'
     or not public.is_vouched() then
    return false;
  end if;
  -- Both row rules ask within one request, which is one page.
  if coalesce(current_setting('ajinkyans.page_counted', true), '') = '' then
    perform set_config('ajinkyans.page_counted', '1', true);
    -- Losing a count in a crash does no harm, so nobody waits for it to reach the disk.
    perform set_config('synchronous_commit', 'off', true);
    insert into public.reading_pace as pace (member_id, hour, pages) values (v_member, v_hour, 1)
    on conflict (member_id) do update set
      hour = v_hour,
      pages = case when pace.hour = v_hour then pace.pages + 1 else 1 end,
      fast_at = case when pace.hour = v_hour and pace.pages + 1 = 300 then now() else pace.fast_at end
    returning pages into v_pages;
    if v_pages > 600 then
      raise sqlstate 'PT429' using message = 'too many pages in an hour';
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.may_read_members() from public, anon, authenticated, service_role;
grant execute on function public.may_read_members() to authenticated;

alter policy profiles_select on public.profiles
using (id = (select auth.uid()) or (select public.may_read_members()));
alter policy photo_tags_select on public.photo_tags
using (created_by = (select auth.uid()) or (select public.may_read_members()));

create or replace function public.pending_members(
  p_school_number text default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 50
)
returns table (id uuid, username text, school_number text, joining_year integer, passout_year integer, created_at timestamptz)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'pending_members: limit must be between 1 and 50' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'pending_members: a cursor needs both its time and its id' using errcode = '22023';
  end if;
  return query
  select p.id, p.username, p.school_number, p.joining_year::integer, p.passout_year::integer, p.created_at
  from public.profiles p
  where p.status = 'pending'
    and (p_school_number is null or p.school_number = p_school_number)
    and (p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id))
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;
revoke all on function public.pending_members(text, timestamptz, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.pending_members(text, timestamptz, uuid, integer) to authenticated;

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
  order by p.created_at asc, p.id asc
  limit 100;
$$;

do $$
declare
  v_reader regprocedure;
begin
  for v_reader in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('blocked_members', 'feed_photos', 'feed_posts', 'held_photos', 'notices_page')
  loop
    execute format('alter function %s volatile', v_reader);
  end loop;
end;
$$;

create or replace function public.unusual_activity()
returns table (new_admins integer, most_removals integer, fast_readers integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.admin_actions where happened_at > now() - interval '65 minutes' and action = 'admin_added'),
    coalesce((
      select count(*)::integer from public.photos
      where deleted_at > now() - interval '65 minutes'
      group by deleted_by order by count(*) desc limit 1
    ), 0),
    (select count(*)::integer from public.reading_pace where fast_at > now() - interval '65 minutes');
$$;
revoke all on function public.unusual_activity() from public, anon, authenticated, service_role;
grant execute on function public.unusual_activity() to service_role;

-- The Data API has to know at once which functions may write.
notify pgrst, 'reload schema';
