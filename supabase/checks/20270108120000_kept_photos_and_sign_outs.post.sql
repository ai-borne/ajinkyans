-- READ-ONLY post-check for 20270108120000_kept_photos_and_sign_outs.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP row must equal the pre-check's.
-- If row 1 says false, the migration has not been applied, or not all of it.
with
  known (fn, body) as (values
    ('public.end_sign_ins(uuid,uuid,timestamptz,timestamptz)', '2c702e990748d1e858995bb6a3df093f'),
    ('public.may_read_members()', 'f8d0fd83385655fec450bc09e949a1b3'),
    ('public.photos_not_shown(uuid[])', '31aba377a4eb8482dd5eda09ef5b63f3')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc, p.proowner from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname not in ('end_sign_ins', 'may_read_members', 'photos_not_shown')) as functions,
           (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                       || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                       || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                       ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')) as rights,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';'
                       order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal) as triggers,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n') as constraints
  )
select * from (
  select 1 as n, 'CHANGED: the three functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(proconfig = array['search_path=""'] and md5(prosrc) = body and prosecdef = (fn !~ 'photos_not_shown\('), false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'a member may ask about photographs, and only the server may end sign-ins',
         (select bool_and(coalesce(
                   has_function_privilege('authenticated', oid, 'execute') = (fn !~ 'end_sign_ins\(')
                   and has_function_privilege('service_role', oid, 'execute') = (fn ~ 'end_sign_ins\(')
                   and not has_function_privilege('anon', oid, 'execute'), false)) from made),
         'rights on the functions'
  union all
  select 3, 'the function that ends sign-ins has the right to',
         coalesce((select has_table_privilege(m.proowner, 'auth.sessions', 'select') and has_table_privilege(m.proowner, 'auth.sessions', 'delete')
                          and (r.rolbypassrls or r.rolsuper)
                   from made m join pg_roles r on r.oid = m.proowner where m.fn ~ 'end_sign_ins\('), false),
         coalesce((select r.rolname::text from made m join pg_roles r on r.oid = m.proowner where m.fn ~ 'end_sign_ins\('), 'not there')
  union all
  select 4, 'what renews a sign-in goes with it, and so does everything else that hangs on it',
         exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('auth.sessions') and conrelid = to_regclass('auth.refresh_tokens'))
           and not exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('auth.sessions') and confdeltype <> 'c'),
         coalesce((select string_agg(conrelid::regclass::text || ' ' || confdeltype::text, ', ' order by conrelid::regclass::text) from pg_constraint
                   where contype = 'f' and confrelid = to_regclass('auth.sessions')), 'none')
  union all
  select 5, 'KEEP: every other function, row rule, right, trigger and constraint', null::boolean,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
