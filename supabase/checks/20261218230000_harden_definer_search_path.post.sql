-- READ-ONLY post-check for 20261218230000_harden_definer_search_path.sql. Run it in the Supabase SQL editor AFTER applying the migration.
-- It only reads. Every row with a true/false "ok" should say true. Row 4 must equal the pre-check's row 4 (and row 5 its row 5).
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
  select 2, 'all fourteen have an empty search_path',
         (select count(*) from ours where proconfig = array['search_path=""']) = 14,
         (select count(*) from ours where proconfig = array['search_path=""']) || ' of 14'
  union all
  select 3, 'all fourteen still run with the owner''s rights (security definer)',
         (select count(*) from ours where prosecdef) = 14,
         (select count(*) from ours where prosecdef) || ' of 14'
  union all
  select 4, 'KEEP: fingerprint of the fourteen (must equal the pre-check''s row 4)', null::boolean,
         coalesce((select md5(string_agg(oid::regprocedure::text || '|' || prosecdef || '|' || provolatile::text || '|' || proowner::regrole::text
                  || '|' || pg_get_function_result(oid) || '|' || coalesce(proacl::text, 'default'), E'\n' order by oid::regprocedure::text))
           from ours), 'none')
  union all
  select 5, 'KEEP: who may run each of the fourteen (must equal the pre-check''s row 5)', null::boolean,
         (select string_agg(proname || ' ' || case when has_function_privilege('anon', oid, 'execute') then 'a' else '-' end
                || case when has_function_privilege('authenticated', oid, 'execute') then 'u' else '-' end
                || case when has_function_privilege('service_role', oid, 'execute') then 's' else '-' end, ', ' order by proname) from ours)
  union all
  select 6, 'no security definer function of ours in public is left with an open search_path (the CI guard''s rule)',
         not exists (select 1 from fn where prosecdef and not safe and proname <> 'rls_auto_enable'),
         coalesce((select string_agg(proname, ', ' order by proname) from fn where prosecdef and not safe and proname <> 'rls_auto_enable'), 'none')
  union all
  select 7, 'INFO: temporary-object privilege by role (and whether it comes only from the public default)', null::boolean,
         coalesce((select string_agg(rolname, ', ' order by rolname) from pg_roles
                   where rolname !~ '^pg_' and has_database_privilege(oid, current_database(), 'TEMP')), 'none')
         || ' | granted to public: ' || coalesce((select bool_or(a.grantee = 0 and a.privilege_type = 'TEMPORARY')::text
                   from pg_database d, aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a where d.datname = current_database()), 'unknown')
  union all
  select 8, 'INFO: may signed-in members and anon create objects in the public schema', null::boolean,
         'authenticated=' || has_schema_privilege('authenticated', 'public', 'CREATE') || ' anon=' || has_schema_privilege('anon', 'public', 'CREATE')
  union all
  select 9, 'INFO: definer functions in public that are NOT among the fourteen and are not safe (rls_auto_enable is expected here; it is not ours)', null::boolean,
         coalesce((select string_agg(proname || ' [' || coalesce(array_to_string(proconfig, ','), 'no setting') || ']', ', ' order by proname)
                   from fn where prosecdef and not safe and proname not in ('appoint_captain', 'captain_review_enabled', 'complete_tag_email', 'enforce_upload_burst', 'glance_photos', 'is_admin', 'is_vouched', 'notify_photo_tag', 'promote_founder', 'tag_email_candidates', 'tag_emails_sent_today', 'upload_burst_count', 'vouch_for', 'vouching_enabled')), 'none')
  union all
  select 10, 'INFO: rls_auto_enable, if it exists in any schema: owner, definer, setting (read it, do not change it here)', null::boolean,
         coalesce((select string_agg(s.nspname || '.' || p.proname || ' owner=' || p.proowner::regrole::text || ' definer=' || p.prosecdef
                   || ' setting=' || coalesce(array_to_string(p.proconfig, ','), 'none'), '; ')
                   from pg_proc p join pg_namespace s on s.oid = p.pronamespace where p.proname = 'rls_auto_enable'), 'not present')
) checks
order by n;
