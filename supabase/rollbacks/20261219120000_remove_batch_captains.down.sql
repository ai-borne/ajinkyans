-- Undo 20261219120000_remove_batch_captains.sql. Not a migration: the Supabase CLI never applies this folder.
-- SRP: one undo, run as one unit in one transaction, so the captain role is never left half restored; splitting it would allow that.
--
-- Run it by hand, in one go, only if the captain role has to come back. Roll the app back first.
-- It puts back, exactly as they were before the migration: the batch_captains table (renamed back) with its select rule,
-- grants and row security; the captain role for every non-admin profile that holds a seat in it; the five-argument
-- can_read_photo, photos_select, search_photos, held_photos, can_moderate_photo, remove_photo, the photos_moderate
-- rule's USING part, appoint_captain, captain_review_enabled, the captain_review setting row and the release guard.
-- Photographs, tags and notices are never touched. Safe to run twice.
--
-- THE SETTING ROW comes back switched off, which is how the migration found it unless the pre-check's KEEP row said
-- "captain_review enabled=true". Only in that case, after this file, run:
--   update public.app_flags set enabled = true where key = 'captain_review';
--
-- FROM PHASE 14 ON (20261221140000_account_deletion.sql) THIS CANNOT RUN: that migration dropped retired_batch_captains,
-- so who held each seat is no longer in the database. It stops at once, changing nothing. The record is the SAVE row of
-- the Phase 14 pre-check and the KEEP rows of this phase's pre-check.

do $$
begin
  if to_regclass('public.retired_batch_captains') is null and to_regclass('public.batch_captains') is null then
    raise exception 'remove_batch_captains rollback: retired_batch_captains was dropped by 20261221140000_account_deletion.sql, so this cannot run; nothing was changed';
  end if;
end;
$$;

alter table public.profiles drop constraint if exists profiles_role_not_captain;

do $$
begin
  if to_regclass('public.retired_batch_captains') is not null and to_regclass('public.batch_captains') is null then
    alter table public.retired_batch_captains rename to batch_captains;
  end if;
end;
$$;

alter table public.batch_captains enable row level security;
alter table public.batch_captains force row level security;
drop policy if exists batch_captains_select on public.batch_captains;
create policy batch_captains_select on public.batch_captains
for select to authenticated
using (is_vouched());
revoke all on public.batch_captains from public, anon;
grant select (passout_year, profile_id, appointed_by, created_at) on public.batch_captains to authenticated;

do $$
begin
  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles p set role = 'captain'
  where p.role = 'alumnus'
    and exists (select 1 from public.batch_captains c where c.profile_id = p.id);
  perform set_config('ajinkyans.privileged', '', true);
end;
$$;

-- The read rule, its policy and the search, as 20261209120000_moderation.sql left them.
create or replace function public.can_read_photo(
  p_uploader uuid,
  p_batch integer,
  p_uploader_year integer,
  p_status moderation_status,
  p_deleted timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select p_deleted is null
    and (select is_vouched())
    and (
      p_status = 'clear'
      or p_uploader = (select auth.uid())
      or (select is_admin())
      or exists (
        select 1
        from batch_captains c
        where c.profile_id = (select auth.uid())
          and (
            c.passout_year = p_batch
            or c.passout_year = p_uploader_year
          )
      )
    );
$$;

revoke all on function public.can_read_photo(uuid, integer, integer, moderation_status, timestamptz) from public, anon;
grant execute on function public.can_read_photo(uuid, integer, integer, moderation_status, timestamptz) to authenticated;

alter policy photos_select on public.photos
using (
  can_read_photo(
    uploader_id,
    batch_year,
    (select passout_year from profiles where id = photos.uploader_id),
    moderation_status,
    deleted_at
  )
);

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
    and can_read_photo(p.uploader_id, p.batch_year, uploader.passout_year, p.moderation_status, p.deleted_at)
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

drop function if exists public.can_read_photo(uuid, moderation_status, timestamptz);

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
    and (
      (select is_admin())
      or exists (
        select 1
        from batch_captains c
        where c.profile_id = (select auth.uid())
          and (
            c.passout_year = p.batch_year
            or c.passout_year = uploader.passout_year
          )
      )
    )
  order by p.created_at asc, p.id asc;
$$;

-- Removal, as 20261218220000_remove_photo.sql left it.
create or replace function public.can_moderate_photo(p_uploader uuid, p_batch integer)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select public.is_admin())
    or exists (
      select 1
      from public.batch_captains c
      join public.profiles uploader on uploader.id = p_uploader
      where c.profile_id = (select auth.uid())
        and (
          c.passout_year = p_batch
          or c.passout_year = uploader.passout_year
        )
    );
$$;

create or replace function public.remove_photo(p_photo_id uuid)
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
  update public.photos
  set deleted_at = now(), deleted_by = v_member
  where id = p_photo_id
    and deleted_at is null
    and public.can_moderate_photo(uploader_id, batch_year)
  returning id into v_removed;
  return v_removed;
end;
$$;

revoke all on function public.can_moderate_photo(uuid, integer) from public, anon;
revoke all on function public.remove_photo(uuid) from public, anon;
grant execute on function public.can_moderate_photo(uuid, integer) to authenticated;
grant execute on function public.remove_photo(uuid) to authenticated;

alter policy photos_moderate on public.photos
using (
  deleted_at is null
  and (select public.is_vouched())
  and (select public.can_moderate_photo(uploader_id, batch_year))
);

-- Appointing, and the captain review setting, as 20261218230000_harden_definer_search_path.sql left them.
create or replace function public.appoint_captain(target uuid, year integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous uuid;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if year < 1961 or year > extract(year from now())::int + 1 then
    raise exception 'invalid year';
  end if;
  if not exists (
    select 1 from public.profiles where id = target and status = 'vouched'
  ) then
    raise exception 'captain must be a vouched alumnus';
  end if;

  select profile_id into previous from public.batch_captains where passout_year = year;

  insert into public.batch_captains (passout_year, profile_id, appointed_by)
  values (year, target, auth.uid())
  on conflict (passout_year) do update
    set profile_id = excluded.profile_id,
        appointed_by = excluded.appointed_by,
        created_at = now();

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set role = 'captain' where id = target and role = 'alumnus';

  if previous is not null and previous <> target then
    update public.profiles
    set role = 'alumnus'
    where id = previous
      and role = 'captain'
      and not exists (select 1 from public.batch_captains where profile_id = previous);
  end if;
end;
$$;

revoke all on function public.appoint_captain(uuid, integer) from public, anon;
grant execute on function public.appoint_captain(uuid, integer) to authenticated;

insert into public.app_flags (key, enabled) values ('captain_review', false) on conflict (key) do nothing;

create or replace function public.captain_review_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select enabled from public.app_flags where key = 'captain_review'), false);
$$;

revoke all on function public.captain_review_enabled() from public, anon;
grant execute on function public.captain_review_enabled() to anon, authenticated;

-- The release guard, as 20261218200000_captain_review.sql left it.
create or replace function public.guard_photo_release()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.moderation_status = 'clear'
    and old.moderation_status is distinct from 'clear'
    and (select auth.uid()) is not null
    and not (select is_admin())
    and not (select captain_review_enabled())
  then
    raise exception 'Only an admin can release a held photograph' using errcode = '42501';
  end if;
  return new;
end;
$$;
