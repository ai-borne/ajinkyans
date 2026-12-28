-- READ-ONLY post-check for 20270102130000_leave_nothing.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If every row says false, the migration has not been applied.
with
  known (fn, body) as (
    values ('public.forget_member()', '148d373f48dbed11d1d6816cae470c42')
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
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('forget_member')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'vouches_hash_with_voucher' and contype <> 'n')
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('profiles_forget_member')) as triggers
  )
select * from (
  select 1 as n, 'CHANGED: the function is the one the repository knows, runs as its owner and looks names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nobody may call it',
         coalesce((select not has_function_privilege('anon', o, 'execute') and not has_function_privilege('authenticated', o, 'execute')
                          and not has_function_privilege('service_role', o, 'execute') from (select to_regprocedure('public.forget_member()')::oid as o) f where o is not null), false),
         'rights on forget_member'
  union all
  select 3, 'CHANGED: it runs before every profile that goes',
         exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_forget_member' and tgenabled = 'O' and tgfoid = to_regprocedure('public.forget_member()')),
         'profiles_forget_member'
  union all
  select 4, 'CHANGED: only a vouch whose voucher has left may be without an address',
         exists (select 1 from pg_constraint where conrelid = 'public.vouches'::regclass and conname = 'vouches_hash_with_voucher')
           and to_regclass('public.vouches_vouched_by_idx') is not null,
         'vouches'
  union all
  select 5, 'KEEP: vouches and tags',
         null::boolean,
         (select 'vouches=' || count(*) from public.vouches) || (select ' tags=' || count(*) from public.photo_tags)
  union all
  select 6, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
