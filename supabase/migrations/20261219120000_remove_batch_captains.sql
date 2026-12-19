-- Remove the batch captain role. DRAFT: written and tested, NOT applied to Supabase.
-- SRP: one change, applied or undone as one unit in one transaction, so the role is never left half removed; splitting it would allow that.
--
-- WHY. Sunil's answer 1 (docs/plans/social-redesign.md, Phase 4): "Lets remove the role of captains. Let admin only
-- handle it." Admins alone now see held photographs (beside each photograph's uploader), release them and remove
-- photographs. Nobody gains a power: every former captain keeps exactly an ordinary vouched member's rights.
--
-- WHAT CHANGES.
--   can_read_photo   becomes (p_uploader, p_status, p_deleted): not removed, caller vouched, and clear, or the caller
--                    uploaded it, or the caller is an admin. photos_select and search_photos call it; the old
--                    five-argument version is dropped.
--   held_photos      lists held photographs for admins only.
--   guard_photo_release  only an admin may set a held photograph clear (no setting any more).
--   remove_photo and the photos_moderate rule's USING part call is_admin(); can_moderate_photo is dropped.
--   appoint_captain, captain_review_enabled and the captain_review row of app_flags are dropped.
--   profiles         every profile with the role captain becomes alumnus. The role guard's own trigger moves its
--                    updated_at, as it does for any change to a profile; nothing else on the profile changes.
--   batch_captains   renamed retired_batch_captains, rows kept exactly so the rollback can restore who was captain.
--                    Its select rule is dropped, nothing is granted on it to anon or authenticated, row security stays
--                    forced. Phase 14 drops it.
--   profiles_role_not_captain  a check that stops anyone, the service key included, making a captain again. The value
--                    'captain' stays in the profile_role enum: removing one enum value means rebuilding the type and
--                    every column and function that uses it, which is far riskier than the unused value.
--
-- WHAT DOES NOT CHANGE. No photograph, tag or notice is touched. Uploading, tagging, the family link (glance_photos
-- lists clear photographs only) and vouching are as they were. search_photos keeps its arguments, order and result.
--
-- IT STOPS, CHANGING NOTHING, if a non-admin has the role captain without a seat in batch_captains, or a seat belongs
-- to a non-admin whose role is not captain (the pre-check's first row says the same before you start).
--
-- APPLY ORDER. The app on this branch works on the database before and after this, so either order is safe. Run the
-- pre-check first, then this file in one go in the SQL editor, then the post-check. Safe to run twice.
-- Undo with supabase/rollbacks/20261219120000_remove_batch_captains.down.sql.

do $$
declare
  v_mismatch integer;
begin
  if to_regclass('public.batch_captains') is not null then
    if to_regclass('public.retired_batch_captains') is not null then
      raise exception 'remove_batch_captains: both batch_captains and retired_batch_captains exist; stop and check by hand';
    end if;
    execute $check$
      select count(*)::integer from (
        select p.id from public.profiles p
        where p.role = 'captain'
          and not exists (select 1 from public.batch_captains c where c.profile_id = p.id)
        union all
        select c.profile_id from public.batch_captains c
        join public.profiles p on p.id = c.profile_id
        where p.role not in ('captain', 'admin')
      ) mismatched
    $check$ into v_mismatch;
    if v_mismatch > 0 then
      raise exception 'remove_batch_captains: % captain role(s) and seat(s) do not match; nothing was changed', v_mismatch;
    end if;
  end if;
end;
$$;

-- The one read rule: no captain clause.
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

revoke all on function public.can_read_photo(uuid, public.moderation_status, timestamptz) from public, anon;
grant execute on function public.can_read_photo(uuid, public.moderation_status, timestamptz) to authenticated;

alter policy photos_select on public.photos
using (public.can_read_photo(uploader_id, moderation_status, deleted_at));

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

drop function if exists public.can_read_photo(uuid, integer, integer, public.moderation_status, timestamptz);

-- The review list: admins only.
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

-- Releasing: only an admin, always. The photo check and the SQL editor have no signed-in member and are not affected.
create or replace function public.guard_photo_release()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.moderation_status = 'clear'
    and old.moderation_status is distinct from 'clear'
    and (select auth.uid()) is not null
    and not (select public.is_admin())
  then
    raise exception 'Only an admin can release a held photograph' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Removing: only an admin. remove_photo keeps its name, argument, grants and owner's rights.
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
    and (select public.is_admin())
  returning id into v_removed;
  return v_removed;
end;
$$;

alter policy photos_moderate on public.photos
using (
  deleted_at is null
  and (select public.is_vouched())
  and (select public.is_admin())
);

drop function if exists public.can_moderate_photo(uuid, integer);
drop function if exists public.appoint_captain(uuid, integer);
drop function if exists public.captain_review_enabled();
delete from public.app_flags where key = 'captain_review';

-- Every captain becomes an alumnus, through the role guard's own privileged setting, which is switched off again at once.
do $$
begin
  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set role = 'alumnus' where role = 'captain';
  perform set_config('ajinkyans.privileged', '', true);
end;
$$;

do $$
begin
  if to_regclass('public.batch_captains') is not null then
    alter table public.batch_captains rename to retired_batch_captains;
  end if;
end;
$$;

drop policy if exists batch_captains_select on public.retired_batch_captains;
revoke all on public.retired_batch_captains from public, anon, authenticated;
alter table public.retired_batch_captains enable row level security;
alter table public.retired_batch_captains force row level security;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_not_captain' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_role_not_captain check (role <> 'captain');
  end if;
end;
$$;
