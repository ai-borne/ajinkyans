-- READ-ONLY post-check for 20261227120000_upload_claims.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied.
with
  mine (fn) as (
    values ('public.take_upload_claim(uuid,uuid)'), ('public.claim_upload(uuid)'), ('public.photo_takes_claim()'), ('public.upload_check_passed(uuid)')
  ),
  known (fn, body, member, server) as (
    values ('public.take_upload_claim(uuid,uuid)', 'abad3559d003d5c35ec06bd553a6e8d7', false, false),
           ('public.claim_upload(uuid)', 'e115625d001dfc853007d92d3d0897f9', true, false),
           ('public.photo_takes_claim()', '94d12a2bd8af49db46f8b54466b37158', false, false),
           ('public.upload_check_passed(uuid)', '7bf9c27d5228509f9abdcb312e98fee3', false, true)
  ),
  made as (
    select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc, p.proowner
    from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)
  ),
  busiest as (
    select coalesce(max(hour), 0) as hour, coalesce(max(day), 0) as day from (
      select count(*) over (partition by uploader_id order by created_at range between interval '1 hour' preceding and current row) as hour,
             count(*) over (partition by uploader_id order by created_at range between interval '1 day' preceding and current row) as day
      from public.photos
    ) running
  ),
  shape as (
    select (select md5(coalesce(string_agg(polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-') || coalesce(pg_get_expr(polwithcheck, polrelid), '-'),
                     ';' order by polname), '')) from pg_policy where polrelid = 'public.photos'::regclass) as row_rules,
           (select md5(coalesce(string_agg(conname || pg_get_constraintdef(oid), ';' order by conname), ''))
            from pg_constraint where conrelid = 'public.photos'::regclass) as table_rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'upload_claims') as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.oid not in (select to_regprocedure(fn) from mine where to_regprocedure(fn) is not null)) as functions
  )
select * from (
  select 1 as n, 'CHANGED: every photograph saved is counted, after the row rules, and the trigger is on' as "check",
         exists (select 1 from pg_trigger t where t.tgrelid = 'public.photos'::regclass and t.tgname = 'photos_claim'
                   and t.tgfoid = to_regprocedure('public.photo_takes_claim()') and t.tgtype = 5 and t.tgenabled = 'O') as ok,
         'photos_claim' as detail
  union all
  select 2, 'CHANGED: the four functions are the ones the repository knows, run as their owner and look names up nowhere else',
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made),
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made)
  union all
  select 3, 'a member may only ask, only the server may say that a check was passed, and a visitor may do neither',
         (select bool_and(coalesce(not has_function_privilege('anon', oid, 'execute')
                                   and has_function_privilege('authenticated', oid, 'execute') = member
                                   and has_function_privilege('service_role', oid, 'execute') = server, false)) from made),
         'rights on the four functions'
  union all
  select 4, 'the count is out of reach of the API: row security is on, with no row rule and no right for anyone',
         coalesce((select c.relrowsecurity and not exists (select 1 from pg_policy where polrelid = c.oid)
                          and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner)
                          and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null)
                   from pg_class c where c.oid = to_regclass('public.upload_claims')), false),
         coalesce((select relacl::text from pg_class where oid = to_regclass('public.upload_claims')), 'none or not there')
  union all
  select 5, 'the count goes with the member''s account, and holds a key once for each member',
         (select count(*) from pg_constraint
          where conrelid = to_regclass('public.upload_claims')
            and ((contype = 'f' and confrelid = 'public.profiles'::regclass and confdeltype = 'c') or (contype = 'p' and cardinality(conkey) = 2))) = 2,
         'the rules on upload_claims'
  union all
  select 6, 'the owner of the functions is a role that row security does not hold back, so the count sees every row',
         (select bool_and(coalesce(r.rolsuper or r.rolbypassrls, false)) from made left join pg_roles r on r.oid = made.proowner),
         (select coalesce(string_agg(distinct pg_get_userbyid(proowner)::text, ', '), 'not there') from made)
  union all
  select 7, 'there is no trigger on photographs that the repository does not know, and all are on',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photos'::regclass and not tgisinternal)
           = 'photos_burst O, photos_claim O, photos_guard_release O, photos_join_post O, photos_leave_post O, photos_touch_updated_at O, photos_upload_key_immutable O, photos_year O',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photos'::regclass and not tgisinternal)
  union all
  select 8, 'KEEP: the most photographs one member ever added within an hour and within a day (the limits are 100 and 300)', null::boolean,
         (select 'hour=' || hour || ' day=' || day from busiest)
  union all
  select 9, 'KEEP: photographs', null,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 10, 'KEEP: every row rule and table rule on photographs, and every right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
