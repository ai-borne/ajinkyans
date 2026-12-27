-- READ-ONLY post-check for 20261228120000_sign_in_links.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied.
with
  mine (fn) as (values ('public.ask_sign_in_link(text)'), ('public.guard_sign_in_link()')),
  known (fn, body, member) as (
    values ('public.ask_sign_in_link(text)', '1692bbb315dfc6508ece734ca2a6c094', true),
           ('public.guard_sign_in_link()', '7d252e1b0e57bbc0727263fbb59d9272', false)
  ),
  made as (
    select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc, p.proowner
    from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)
  ),
  on_sign_ins as (
    select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none') as triggers
    from pg_trigger where tgrelid = 'auth.identities'::regclass and not tgisinternal
  ),
  sign_ins as (
    select coalesce((select string_agg(provider || '=' || n, ' ' order by provider)
                     from (select provider, count(*) as n from auth.identities group by provider) by_provider), 'none') as by_provider,
           (select count(*) from (select user_id from auth.identities group by user_id having count(*) > 1) two) as with_two,
           (select count(*) from public.profiles p where not exists (select 1 from auth.identities i where i.user_id = p.id)) as with_none
  ),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'sign_in_links') as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.oid not in (select to_regprocedure(fn) from mine where to_regprocedure(fn) is not null)) as functions
  )
select * from (
  select 1 as n, 'CHANGED: every new way to sign in is looked at before it is added, and the trigger is on' as "check",
         exists (select 1 from pg_trigger t where t.tgrelid = 'auth.identities'::regclass and t.tgname = 'identities_guard_link'
                   and t.tgfoid = to_regprocedure('public.guard_sign_in_link()') and t.tgtype = 7 and t.tgenabled = 'O' and t.tgqual is null) as ok,
         'identities_guard_link' as detail
  union all
  select 2, 'CHANGED: the two functions are the ones the repository knows, run as their owner and look names up nowhere else',
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made),
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made)
  union all
  select 3, 'a member may only ask, and a visitor and the server may do nothing',
         (select bool_and(coalesce(not has_function_privilege('anon', oid, 'execute')
                                   and has_function_privilege('authenticated', oid, 'execute') = member
                                   and not has_function_privilege('service_role', oid, 'execute'), false)) from made),
         'rights on the two functions'
  union all
  select 4, 'the requests are out of reach of the API: row security is on, with no row rule and no right for anyone',
         coalesce((select c.relrowsecurity and not exists (select 1 from pg_policy where polrelid = c.oid)
                          and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner)
                          and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null)
                   from pg_class c where c.oid = to_regclass('public.sign_in_links')), false),
         coalesce((select relacl::text from pg_class where oid = to_regclass('public.sign_in_links')), 'none or not there')
  union all
  select 5, 'a request goes with the member''s account, there is one for a member, and only for a provider we use',
         (select count(*) from pg_constraint
          where conrelid = to_regclass('public.sign_in_links')
            and ((contype = 'f' and confrelid = 'public.profiles'::regclass and confdeltype = 'c')
                 or (contype = 'p' and cardinality(conkey) = 1) or conname = 'sign_in_links_provider')) = 3,
         'the rules on sign_in_links'
  union all
  select 6, 'the owner of the functions may read the ways to sign in, and row security does not hold it back',
         (select bool_and(coalesce((r.rolsuper or r.rolbypassrls) and has_table_privilege(r.oid, 'auth.identities', 'select'), false))
          from made left join pg_roles r on r.oid = made.proowner),
         (select coalesce(string_agg(distinct pg_get_userbyid(proowner)::text, ', '), 'not there') from made)
  union all
  select 7, 'there is no other trigger on the ways to sign in',
         (select triggers = 'identities_guard_link O' from on_sign_ins), (select triggers from on_sign_ins)
  union all
  select 8, 'KEEP: ways to sign in, by provider', null::boolean, (select by_provider from sign_ins)
  union all
  select 9, 'KEEP: accounts with more than one way to sign in, and members with none', null,
         (select 'more than one=' || with_two || ' none=' || with_none from sign_ins)
  union all
  select 10, 'KEEP: every right and function that was there', null, (select 'rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
