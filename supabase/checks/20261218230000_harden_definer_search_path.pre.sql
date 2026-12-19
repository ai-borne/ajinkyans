-- READ-ONLY pre-check for 20261218230000_harden_definer_search_path.sql. Run it in the Supabase SQL editor BEFORE applying the migration.
-- It only reads. Every row with a true/false "ok" should say true. The rows with ok = null are for you to read, and to
-- keep: the fingerprint in row 4 must be the same in the post-check (the migration changes nothing it covers).
with
  fn as (
    select p.oid, p.proname, p.prosecdef, p.proconfig, p.proacl, p.proowner, p.provolatile,
           (exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as c(setting) where c.setting = 'search_path=""' or c.setting ~ '^search_path=.*pg_temp$')) as safe
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public'
  ),
  ours as (select * from fn where proname in ('appoint_captain', 'captain_review_enabled', 'complete_tag_email', 'enforce_upload_burst', 'glance_photos', 'is_admin', 'is_vouched', 'notify_photo_tag', 'promote_founder', 'tag_email_candidates', 'tag_emails_sent_today', 'upload_burst_count', 'vouch_for', 'vouching_enabled'))
select * from (
  select 1 as n, 'all fourteen functions exist' as "check", (select count(*) from ours) = 14 as ok,
         (select count(*) from ours) || ' of 14 found' as detail
  union all
  select 2, 'all fourteen are still on the old setting (so the migration has work to do)',
         (select count(*) from ours where not safe) = 14,
         coalesce((select string_agg(proname, ', ' order by proname) from ours where safe), 'none are safe yet') || ' (already safe)'
  union all
  select 3, 'every table, type and function the new bodies name is there',
         (select count(*) from information_schema.tables where table_schema = 'public'
            and table_name in ('profiles', 'vouches', 'photos', 'photo_tags', 'notifications', 'batch_captains', 'app_flags', 'archive_glance')) = 8
         and (select count(*) from pg_type t join pg_namespace s on s.oid = t.typnamespace
              where s.nspname = 'public' and t.typname in ('profile_status', 'photo_house', 'occasion')) = 3
         and exists (select 1 from fn where proname = 'utc_day_start')
         and to_regclass('auth.users') is not null,
         'tables ' || (select count(*) from information_schema.tables where table_schema = 'public'
            and table_name in ('profiles', 'vouches', 'photos', 'photo_tags', 'notifications', 'batch_captains', 'app_flags', 'archive_glance')) || ' of 8'
  union all
  select 4, 'KEEP: fingerprint of the fourteen (arguments, result, security mode, volatility, owner, grants): must be the same after', null::boolean,
         coalesce((select md5(string_agg(oid::regprocedure::text || '|' || prosecdef || '|' || provolatile::text || '|' || proowner::regrole::text
                  || '|' || pg_get_function_result(oid) || '|' || coalesce(proacl::text, 'default'), E'\n' order by oid::regprocedure::text))
           from ours), 'none')
  union all
  select 5, 'KEEP: who may run each of the fourteen (a = anon, u = signed-in, s = service key)', null::boolean,
         (select string_agg(proname || ' ' || case when has_function_privilege('anon', oid, 'execute') then 'a' else '-' end
                || case when has_function_privilege('authenticated', oid, 'execute') then 'u' else '-' end
                || case when has_function_privilege('service_role', oid, 'execute') then 's' else '-' end, ', ' order by proname) from ours)
  union all
  select 6, 'INFO: temporary-object privilege by role (and whether it comes only from the public default)', null::boolean,
         coalesce((select string_agg(rolname, ', ' order by rolname) from pg_roles
                   where rolname !~ '^pg_' and has_database_privilege(oid, current_database(), 'TEMP')), 'none')
         || ' | granted to public: ' || coalesce((select bool_or(a.grantee = 0 and a.privilege_type = 'TEMPORARY')::text
                   from pg_database d, aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a where d.datname = current_database()), 'unknown')
  union all
  select 7, 'INFO: may signed-in members and anon create objects in the public schema', null::boolean,
         'authenticated=' || has_schema_privilege('authenticated', 'public', 'CREATE') || ' anon=' || has_schema_privilege('anon', 'public', 'CREATE')
  union all
  select 8, 'INFO: definer functions in public that are NOT among the fourteen and are not safe (rls_auto_enable is expected here; it is not ours)', null::boolean,
         coalesce((select string_agg(proname || ' [' || coalesce(array_to_string(proconfig, ','), 'no setting') || ']', ', ' order by proname)
                   from fn where prosecdef and not safe and proname not in ('appoint_captain', 'captain_review_enabled', 'complete_tag_email', 'enforce_upload_burst', 'glance_photos', 'is_admin', 'is_vouched', 'notify_photo_tag', 'promote_founder', 'tag_email_candidates', 'tag_emails_sent_today', 'upload_burst_count', 'vouch_for', 'vouching_enabled')), 'none')
  union all
  select 9, 'INFO: rls_auto_enable, if it exists in any schema: owner, definer, setting (read it, do not change it here)', null::boolean,
         coalesce((select string_agg(s.nspname || '.' || p.proname || ' owner=' || p.proowner::regrole::text || ' definer=' || p.prosecdef
                   || ' setting=' || coalesce(array_to_string(p.proconfig, ','), 'none'), '; ')
                   from pg_proc p join pg_namespace s on s.oid = p.pronamespace where p.proname = 'rls_auto_enable'), 'not present')
) checks
order by n;
