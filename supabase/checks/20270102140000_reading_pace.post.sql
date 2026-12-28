-- READ-ONLY post-check for 20270102140000_reading_pace.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If every row says false, the migration has not been applied.
with
  known (fn, body, owner) as (
    values ('public.held_photos()', 'f8a4ebba052ad88a7e440fd5ffc1bfcd', false), ('public.may_read_members()', '3dbbeb2977a27d5210da746f4d520e0b', true), ('public.pending_members(text,timestamptz,uuid,integer)', 'ba88859817377b546d5890bc21a77186', false), ('public.unusual_activity()', '5a454b5f93c9977ac36497c686ccc1c8', true)
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('reading_pace', 'reading_pace_pkey')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('held_photos', 'may_read_members', 'pending_members', 'unusual_activity')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conrelid <> coalesce(to_regclass('public.reading_pace'), 0))
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('profiles_select', 'photo_tags_select')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('')) as triggers
  )
select * from (
  select 1 as n, 'CHANGED: the four functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef = owner and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'members may ask for the lists, and the server alone for the counts',
         coalesce((select bool_and(has_function_privilege('authenticated', o, 'execute') = true and has_function_privilege('service_role', o, 'execute') = false and not has_function_privilege('anon', o, 'execute')) from (select to_regprocedure('public.may_read_members()')::oid as o) f where o is not null)
           and (select bool_and(has_function_privilege('authenticated', o, 'execute') = true and has_function_privilege('service_role', o, 'execute') = false and not has_function_privilege('anon', o, 'execute')) from (select to_regprocedure('public.pending_members(text,timestamptz,uuid,integer)')::oid as o) f where o is not null)
           and (select bool_and(has_function_privilege('authenticated', o, 'execute') = false and has_function_privilege('service_role', o, 'execute') = true and not has_function_privilege('anon', o, 'execute')) from (select to_regprocedure('public.unusual_activity()')::oid as o) f where o is not null), false),
         'rights on the functions'
  union all
  select 3, 'CHANGED: one row rule each for reading members and tags, and both ask',
         (select count(*) = 2 and bool_and(pg_get_expr(polqual, polrelid) ~ 'may_read_members' and pg_get_expr(polqual, polrelid) !~ 'is_vouched')
            from pg_policy where polrelid in ('public.profiles'::regclass, 'public.photo_tags'::regclass) and polcmd in ('r', '*')),
         'profiles_select, photo_tags_select'
  union all
  select 4, 'nobody has a right on the counts',
         coalesce((select c.relrowsecurity and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner)
                     from pg_class c where c.oid = to_regclass('public.reading_pace')), false),
         'rights on reading_pace'
  union all
  select 5, 'CHANGED: the lists may write their count',
         (select count(*) = 5 and bool_and(p.provolatile = 'v') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('blocked_members', 'feed_photos', 'feed_posts', 'held_photos', 'notices_page')),
         'five lists'
  union all
  select 6, 'CHANGED: the two indexes are there',
         to_regclass('public.reading_pace_fast_idx') is not null and to_regclass('public.profiles_pending_idx') is not null,
         'indexes'
  union all
  select 7, 'KEEP: members and tags',
         null::boolean,
         (select 'members=' || count(*) from public.profiles) || (select ' tags=' || count(*) from public.photo_tags)
  union all
  select 8, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
