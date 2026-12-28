-- READ-ONLY post-check for 20261230130000_one_space_in_names.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 and 2 say false, the migration has not been applied.
with
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('one_space_in_name')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'profiles_username_one_space')
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('profiles_one_space')) as triggers
  )
select * from (
  select 1 as n, 'CHANGED: every new and changed name goes through the rule' as "check",
         exists (select 1 from pg_trigger t where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'profiles_one_space'
                   and t.tgfoid = to_regprocedure('public.one_space_in_name()') and t.tgtype = 23 and t.tgenabled = 'O' and t.tgqual is null)
           and (select md5(prosrc) = 'debcc6f2f11fe29cbd8943da4f2af7cb' from pg_proc where oid = to_regprocedure('public.one_space_in_name()')) as ok,
         'profiles_one_space' as detail
  union all
  select 2, 'CHANGED: no saved name can have two spaces in a row',
         coalesce((select convalidated and pg_get_constraintdef(oid) = 'CHECK ((username !~ '' {2}''::text))'
                   from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_username_one_space'), false),
         'profiles_username_one_space'
  union all
  select 3, 'nobody may call the function',
         not exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r (role)
                     where p.pronamespace = 'public'::regnamespace and p.proname = 'one_space_in_name' and has_function_privilege(r.role, p.oid, 'execute')),
         'rights on one_space_in_name'
  union all
  select 4, 'KEEP: every saved name',
         null::boolean,
         (select 'names=' || count(*) || ' ' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
  union all
  select 5, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
