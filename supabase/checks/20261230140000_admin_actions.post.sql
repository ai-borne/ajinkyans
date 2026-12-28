-- READ-ONLY post-check for 20261230140000_admin_actions.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied.
with
  known (fn, body) as (
    values ('who_acts', '0f4411b163d820025323384cd533c81c'), ('note_photo_action', '917ffe20ca04ddf5c7769b843e3fac99'), ('note_post_action', '65909f45c34cb12f16456c3f4c38b72f'), ('note_report_action', 'dabb5c3d906d5c5b732612717a72fd45'), ('note_new_admin', '6fc74d109f004e10b1e5bf62a744cb0e'), ('note_vouching_switch', 'ed1c10a2aa88e28aadbfa29125d6833a'), ('guard_admin_actions', 'aba8a09e6f6de80662aaa2f95b23f15c'), ('forget_old_admin_actions', '7fa79ca2e0fd25649381826e5f6e665e')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc, p.proowner from known k left join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = k.fn),
  triggers (name, relation) as (
    values ('app_flags_admin_record', 'public.app_flags'), ('photo_reports_admin_record', 'public.photo_reports'), ('photos_admin_record', 'public.photos'), ('posts_admin_record', 'public.posts'), ('profiles_admin_record', 'public.profiles'), ('admin_actions_guard', 'public.admin_actions'), ('admin_actions_guard_all', 'public.admin_actions')
  ),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('admin_actions', 'admin_actions_id_seq')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('who_acts', 'note_photo_action', 'note_post_action', 'note_report_action', 'note_new_admin', 'note_vouching_switch', 'guard_admin_actions', 'forget_old_admin_actions')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conrelid <> coalesce(to_regclass('public.admin_actions'), 0::regclass))
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('admin_actions_select')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('app_flags_admin_record', 'photo_reports_admin_record', 'photos_admin_record', 'posts_admin_record', 'profiles_admin_record', 'admin_actions_guard', 'admin_actions_guard_all')) as triggers
  )
select * from (
  select 1 as n, 'CHANGED: the eight functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef = (fn <> 'who_acts') and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nobody may call them, but for the server, which may have old lines forgotten',
         (select bool_and(coalesce(has_function_privilege('service_role', oid, 'execute') = (fn = 'forget_old_admin_actions')
                                   and not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute'), false)) from made),
         'rights on the eight functions'
  union all
  select 3, 'CHANGED: all seven triggers are there and on',
         not exists (select 1 from triggers k where not exists (
           select 1 from pg_trigger t where t.tgname = k.name and t.tgrelid = to_regclass(k.relation) and t.tgenabled = 'O')),
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none') from pg_trigger where tgname in (select name from triggers))
  union all
  select 4, 'the record can be read by an admin and written by nobody',
         coalesce((select c.relrowsecurity
                          and (select array_agg(r.grantee::regrole::text || ' ' || r.privilege_type) from aclexplode(c.relacl) r where r.grantee <> c.relowner) = array['authenticated SELECT']
                          and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null)
                          and (select array_agg(polcmd::text || ' ' || pg_get_expr(polqual, polrelid)) from pg_policy where polrelid = c.oid) = array['r ( SELECT is_admin() AS is_admin)']
                   from pg_class c where c.oid = to_regclass('public.admin_actions')), false),
         coalesce((select relacl::text from pg_class where oid = to_regclass('public.admin_actions')), 'none or not there')
  union all
  select 5, 'a line outlives the account of anybody in it',
         (select count(*) from pg_constraint where conrelid = to_regclass('public.admin_actions') and contype = 'f' and confrelid = 'public.profiles'::regclass and confdeltype = 'n') = 2,
         'the rules on admin_actions'
  union all
  select 6, 'the owner of the functions is a role that row security does not hold back, so every line can be written',
         (select bool_and(coalesce(r.rolsuper or r.rolbypassrls, false)) from made left join pg_roles r on r.oid = made.proowner),
         (select coalesce(string_agg(distinct pg_get_userbyid(proowner)::text, ', '), 'not there') from made)
  union all
  select 7, 'KEEP: admins, and whether vouching is on',
         null::boolean,
         (select 'admins=' || count(*) from public.profiles where role = 'admin') || ' vouching=' || public.vouching_enabled()
  union all
  select 8, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
