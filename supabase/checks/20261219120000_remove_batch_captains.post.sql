-- READ-ONLY post-check for 20261219120000_remove_batch_captains.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true. The KEEP rows "seats" and "rows" must equal the
-- pre-check's; "roles" must show the pre-check's captains added to alumnus, captain=0, and the same number of admins.
-- If this stops with "relation retired_batch_captains does not exist", the migration has not been applied.
with
  seat as (select passout_year, profile_id from public.retired_batch_captains),
  fn as (
    select p.proname, p.prosrc
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  pol as (
    select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public'
  ),
  retired_grants as (
    select grantee, privilege_type from information_schema.table_privileges
    where table_schema = 'public' and table_name = 'retired_batch_captains' and grantee in ('anon', 'authenticated', 'PUBLIC')
    union all
    select grantee, privilege_type from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'retired_batch_captains' and grantee in ('anon', 'authenticated', 'PUBLIC')
  )
select * from (
  select 1 as n, 'no profile has the role captain' as "check",
         not exists (select 1 from public.profiles where role = 'captain') as ok,
         coalesce((select count(*)::text from public.profiles where role = 'captain' having count(*) > 0), 'none') as detail
  union all
  select 2, 'no function or row rule mentions batch_captains or captain_review',
         not exists (select 1 from fn where prosrc ~ '(^|[^_])batch_captains|captain_review')
           and not exists (select 1 from pol where coalesce(qual, '') || coalesce(with_check, '') ~ 'batch_captains|captain_review'),
         coalesce((select string_agg(proname, ', ') from fn where prosrc ~ '(^|[^_])batch_captains|captain_review'), 'none')
  union all
  select 3, 'appoint_captain, captain_review_enabled, can_moderate_photo and the old can_read_photo are gone',
         not exists (select 1 from fn where proname in ('appoint_captain', 'captain_review_enabled', 'can_moderate_photo'))
           and to_regprocedure('public.can_read_photo(uuid,integer,integer,public.moderation_status,timestamptz)') is null,
         coalesce((select string_agg(proname, ', ') from fn
                   where proname in ('appoint_captain', 'captain_review_enabled', 'can_moderate_photo')), 'none left')
  union all
  select 4, 'the check profiles_role_not_captain is in place',
         exists (select 1 from pg_constraint where conname = 'profiles_role_not_captain' and conrelid = 'public.profiles'::regclass),
         'profiles_role_not_captain'
  union all
  select 5, 'batch_captains is gone; retired_batch_captains has forced row security and no rules',
         to_regclass('public.batch_captains') is null
           and (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.retired_batch_captains'::regclass)
           and not exists (select 1 from pol where tablename = 'retired_batch_captains'),
         'rules: ' || (select count(*) from pol where tablename = 'retired_batch_captains')
  union all
  select 6, 'nothing on retired_batch_captains is granted to anon, authenticated or everyone',
         not exists (select 1 from retired_grants),
         coalesce((select string_agg(grantee || ' ' || privilege_type, ', ') from retired_grants), 'none')
  union all
  select 7, 'the captain_review setting row is gone',
         not exists (select 1 from public.app_flags where key = 'captain_review'),
         'captain_review rows: ' || (select count(*) from public.app_flags where key = 'captain_review')
  union all
  select 8, 'photos_select calls the three-argument read rule, and photos_moderate lets admins only',
         to_regprocedure('public.can_read_photo(uuid,public.moderation_status,timestamptz)') is not null
           and exists (select 1 from pol where policyname = 'photos_select' and qual like '%can_read_photo(uploader_id, moderation_status, deleted_at)%')
           and exists (select 1 from pol where policyname = 'photos_moderate' and qual like '%is_admin()%' and qual not like '%can_moderate_photo%'),
         coalesce((select qual from pol where policyname = 'photos_moderate'), 'no rule')
  union all
  select 9, 'KEEP: seats (pass-out year and profile id)', null::boolean,
         coalesce((select string_agg(passout_year || ' ' || profile_id::text, '; ' order by passout_year) from seat), 'none')
  union all
  select 10, 'KEEP: roles', null::boolean,
         'alumnus=' || (select count(*) from public.profiles where role = 'alumnus')
         || ' captain=' || (select count(*) from public.profiles where role = 'captain')
         || ' admin=' || (select count(*) from public.profiles where role = 'admin')
  union all
  select 11, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
         || ' photos=' || (select count(*) from public.photos)
         || ' tags=' || (select count(*) from public.photo_tags)
         || ' notices=' || (select count(*) from public.notifications)
) checks
order by n;
