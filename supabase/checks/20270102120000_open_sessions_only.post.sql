-- READ-ONLY post-check for 20270102120000_open_sessions_only.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If every row says false, the migration has not been applied.
with
  known (fn, body) as (
    values ('public.refuse_ended_session()', '74ea67fa9d717dc710903a8090a0663a')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('refuse_ended_session')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and true)
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('')) as triggers
  )
select * from (
  select 1 as n, 'CHANGED: the function is the one the repository knows, runs as its owner and looks names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'whoever asks may run it',
         coalesce((select has_function_privilege('anon', o, 'execute') and has_function_privilege('authenticated', o, 'execute')
                          and has_function_privilege('service_role', o, 'execute') from (select to_regprocedure('public.refuse_ended_session()')::oid as o) f where o is not null), false),
         'rights on refuse_ended_session'
  union all
  select 3, 'CHANGED: it is asked before every request',
         coalesce((select string_agg(s, ', ') from pg_roles r, unnest(r.rolconfig) s where r.rolname = 'authenticator' and s like 'pgrst.db_pre_request=%'), 'none') = 'pgrst.db_pre_request=public.refuse_ended_session',
         coalesce((select string_agg(s, ', ') from pg_roles r, unnest(r.rolconfig) s where r.rolname = 'authenticator' and s like 'pgrst.db_pre_request=%'), 'none')
  union all
  select 4, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
