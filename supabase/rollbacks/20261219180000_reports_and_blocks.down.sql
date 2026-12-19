-- Undo 20261219180000_reports_and_blocks.sql. Not a migration: the Supabase CLI never applies this folder.
-- SRP: one undo, run as one unit, so the read rule never names a table that has gone; splitting it would allow that.
--
-- Run it by hand, in one go. The app from the Phase 8 PR works with or without it; an app from Phase 9 on reports and
-- blocks and must be rolled back to Phase 8's first. It puts back Phase 4's can_read_photo, the old notices rule,
-- search_photos (with its grants) and photos_capture_order_idx, then drops the triggers, the functions, the report
-- notices, the tables and every report and block in them, and the reason type. Photographs, tags, likes and like and tag
-- notices are not touched. Safe to run twice.
--
-- PHOTOGRAPHS HELD BY REPORTS STAY HELD. Nothing unreviewed is released. The last statement lists them (photo_id and
-- when reports held it): keep that list, and have an admin look at each one on the Review screen.

create temp table if not exists rolled_back_report_holds (photo_id uuid, held_at timestamptz);
truncate rolled_back_report_holds;

do $$
begin
  if to_regclass('public.photo_report_holds') is not null then
    execute $list$
      insert into rolled_back_report_holds (photo_id, held_at)
      select h.photo_id, h.held_at
      from public.photo_report_holds h
      join public.photos p on p.id = h.photo_id
      where p.moderation_status <> 'clear' and p.deleted_at is null
    $list$;
  end if;
end;
$$;

-- Phase 4's read rule, exactly as it was.
create or replace function public.can_read_photo(
  p_uploader uuid,
  p_status public.moderation_status,
  p_deleted timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_deleted is null
    and (select public.is_vouched())
    and (
      p_status = 'clear'
      or p_uploader = (select auth.uid())
      or (select public.is_admin())
    );
$$;

alter policy notifications_select on public.notifications
using (user_id = auth.uid());

-- search_photos, exactly as Phase 4 left it, with the same grants, and its index.
create or replace function public.search_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house photo_house default null,
  p_occasion occasion default null,
  p_school_number text default null,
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
  house photo_house,
  occasion occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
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
        from photo_tags t
        join profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    ) as tagged_usernames
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
    and (p_batch is null or p.batch_year = p_batch)
    and (p_decade is null or p.decade = p_decade)
    and (p_house is null or p.house = p_house)
    and (p_occasion is null or p.occasion = p_occasion)
    and (
      p_school_number is null
      or exists (
        select 1 from photo_tags t
        where t.photo_id = p.id and t.school_number = p_school_number
      )
      or uploader.school_number = p_school_number
    )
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

revoke all on function public.search_photos(integer, integer, public.photo_house, public.occasion, text, date, timestamptz, uuid, integer)
  from public, anon;
grant execute on function public.search_photos(integer, integer, public.photo_house, public.occasion, text, date, timestamptz, uuid, integer)
  to authenticated;

create index if not exists photos_capture_order_idx
  on public.photos (capture_on asc nulls last, created_at asc, id asc)
  where deleted_at is null and moderation_status = 'clear';

-- Dropping each table drops its triggers and rules with it.
drop table if exists public.photo_report_holds;
drop table if exists public.photo_reports;
drop table if exists public.member_blocks;
drop function if exists public.resolve_photo_report(uuid, boolean);
drop function if exists public.note_photo_report();
drop function if exists public.enforce_report_cap();
drop type if exists public.report_reason;
delete from public.notifications where kind in ('photo_report', 'photo_report_hold');

-- The photographs reports held, still held, for an admin to look at.
select photo_id, held_at from rolled_back_report_holds order by held_at, photo_id;
