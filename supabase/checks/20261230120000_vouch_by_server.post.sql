-- READ-ONLY post-check for 20261230120000_vouch_by_server.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied.
with
  known (fn, body) as (
    values ('public.vouch_by_server(uuid,uuid,text)', 'a67742eb598c2c2ce486c3dc8d0f8133')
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
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('vouch_by_server')) as functions,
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
  select 2, 'only the server may call it: no member and no visitor',
         coalesce((select has_function_privilege('service_role', o, 'execute') = true and has_function_privilege('authenticated', o, 'execute') = false
                          and not has_function_privilege('anon', o, 'execute') from (select to_regprocedure('public.vouch_by_server(uuid, uuid, text)')::oid as o) f where o is not null), false),
         'rights on vouch_by_server'
  union all
  select 3, 'nobody may write a vouch directly',
         not exists (select 1 from pg_class c, aclexplode(c.relacl) r where c.oid = 'public.vouches'::regclass and r.grantee <> c.relowner)
           and not exists (select 1 from pg_attribute where attrelid = 'public.vouches'::regclass and attnum > 0 and attacl is not null),
         'rights on vouches'
  union all
  select 4, 'KEEP: vouches, and members who are vouched',
         null::boolean,
         (select 'vouches=' || count(*) from public.vouches) || (select ' vouched=' || count(*) from public.profiles where status = 'vouched')
  union all
  select 5, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
