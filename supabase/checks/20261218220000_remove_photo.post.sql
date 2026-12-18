-- READ-ONLY post-check for 20261218220000_remove_photo.sql. Run it in the Supabase SQL editor AFTER applying the migration.
-- It only reads. Every row with a true/false "ok" should say true. Compare the KEEP rows with the pre-check's:
-- the photo counts and the WITH CHECK fingerprint must be identical.
with
  fn as (
    select p.oid, p.proname, p.prosecdef, p.proconfig, p.proacl, p.proowner
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public'
  ),
  pol as (
    select cmd, qual, with_check from pg_policies
    where schemaname = 'public' and tablename = 'photos' and policyname = 'photos_moderate'
  )
select * from (
  select 1 as n, 'both functions exist' as "check",
         (select count(*) from fn where proname in ('remove_photo', 'can_moderate_photo')) = 2 as ok,
         coalesce((select string_agg(proname, ', ') from fn where proname in ('remove_photo', 'can_moderate_photo')), 'neither exists') as detail
  union all
  select 2, 'remove_photo runs with the owner''s rights and an empty search path',
         exists (select 1 from fn where proname = 'remove_photo' and prosecdef and proconfig = array['search_path=""']),
         coalesce((select 'definer=' || prosecdef || ' config=' || coalesce(proconfig::text, 'none') from fn where proname = 'remove_photo'), 'missing')
  union all
  select 3, 'can_moderate_photo runs with the caller''s rights and an empty search path',
         exists (select 1 from fn where proname = 'can_moderate_photo' and not prosecdef and proconfig = array['search_path=""']),
         coalesce((select 'definer=' || prosecdef || ' config=' || coalesce(proconfig::text, 'none') from fn where proname = 'can_moderate_photo'), 'missing')
  union all
  select 4, 'only signed-in members may run them: not anon, not the public',
         (select count(*) from fn
          where proname in ('remove_photo', 'can_moderate_photo')
            and not has_function_privilege('anon', oid, 'execute')
            and has_function_privilege('authenticated', oid, 'execute')
            and not exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) where grantee = 0)) = 2,
         'functions that pass: ' || (select count(*) from fn
          where proname in ('remove_photo', 'can_moderate_photo')
            and not has_function_privilege('anon', oid, 'execute')
            and has_function_privilege('authenticated', oid, 'execute')
            and not exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) where grantee = 0)) || ' of 2'
  union all
  select 5, 'photos_moderate is still the UPDATE rule, and now asks the shared rule',
         exists (select 1 from pol where cmd = 'UPDATE' and qual like '%can_moderate_photo%' and qual not like '%batch_captains%'),
         coalesce((select 'cmd=' || cmd from pol), 'no such rule')
  union all
  select 6, 'photos_moderate WITH CHECK part is still there (compare its fingerprint with the pre-check)',
         exists (select 1 from pol where with_check like '%deleted_by%' and with_check like '%moderation_status%'),
         coalesce((select md5(with_check) from pol), 'no such rule')
  union all
  select 7, 'KEEP: photo rows now (must equal the pre-check: nothing was removed by applying)', null::boolean,
         'total=' || (select count(*) from public.photos) || ' removed=' || (select count(*) from public.photos where deleted_at is not null)
  union all
  select 8, 'INFO: the rules on photos, by name', null::boolean,
         (select string_agg(policyname || ' (' || cmd || ')', ', ' order by policyname)
          from pg_policies where schemaname = 'public' and tablename = 'photos')
) checks
order by n;
