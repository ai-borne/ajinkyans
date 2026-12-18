-- READ-ONLY pre-check for 20261218220000_remove_photo.sql. Run it in the Supabase SQL editor BEFORE applying the migration.
-- It only reads. Every row with a true/false "ok" should say true. The rows with ok = null are for you to read, and to
-- keep: compare the photo counts and the WITH CHECK fingerprint with the post-check afterwards.
with
  fn as (
    select p.proname, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public'
  ),
  pol as (
    select cmd, qual, with_check from pg_policies
    where schemaname = 'public' and tablename = 'photos' and policyname = 'photos_moderate'
  )
select * from (
  select 1 as n, 'remove_photo and can_moderate_photo are not there yet' as "check",
         not exists (select 1 from fn where proname in ('remove_photo', 'can_moderate_photo')) as ok,
         coalesce((select string_agg(proname, ', ') from fn where proname in ('remove_photo', 'can_moderate_photo')), 'neither exists') as detail
  union all
  select 2, 'is_admin() and is_vouched() exist (the new functions call them)',
         (select count(*) from fn where proname in ('is_admin', 'is_vouched')) = 2,
         coalesce((select string_agg(proname, ', ') from fn where proname in ('is_admin', 'is_vouched')), 'none found')
  union all
  select 3, 'photos_moderate is the UPDATE rule and still holds the inline captain rule',
         exists (select 1 from pol where cmd = 'UPDATE' and qual like '%batch_captains%' and qual not like '%can_moderate_photo%'),
         coalesce((select 'cmd=' || cmd from pol), 'no such rule')
  union all
  select 4, 'photos has deleted_at and deleted_by',
         (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'photos' and column_name in ('deleted_at', 'deleted_by')) = 2,
         'columns found: ' || (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'photos' and column_name in ('deleted_at', 'deleted_by'))
  union all
  select 5, 'batch_captains and profiles exist',
         (select count(*) from information_schema.tables
          where table_schema = 'public' and table_name in ('batch_captains', 'profiles')) = 2,
         'tables found: ' || (select count(*) from information_schema.tables
          where table_schema = 'public' and table_name in ('batch_captains', 'profiles'))
  union all
  select 6, 'KEEP: photo rows now (must be the same after)', null::boolean,
         'total=' || (select count(*) from public.photos) || ' removed=' || (select count(*) from public.photos where deleted_at is not null)
  union all
  select 7, 'KEEP: fingerprint of the photos_moderate WITH CHECK part (must be the same after)', null::boolean,
         coalesce((select md5(with_check) from pol), 'no such rule')
  union all
  select 8, 'INFO: may signed-in members and anon create temporary tables? (true means the search_path finding is reachable)', null::boolean,
         'authenticated=' || has_database_privilege('authenticated', current_database(), 'TEMP')
         || ' anon=' || has_database_privilege('anon', current_database(), 'TEMP')
  union all
  select 9, 'INFO: older security-definer functions with no empty or pg_temp-last search path (not changed by this migration)', null::boolean,
         coalesce((select string_agg(distinct proname, ', ') from fn
                   where prosecdef and not (proconfig::text like '%pg_temp%' or proconfig::text like '%search_path=""%')), 'none')
) checks
order by n;
