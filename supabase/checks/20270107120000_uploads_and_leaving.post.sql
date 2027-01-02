-- READ-ONLY post-check for 20270107120000_uploads_and_leaving.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied, or not all of it.
with
  known (fn, body) as (values
    ('public.is_leaving(uuid)', '015e65180f950334c35898b110e6645e'),
    ('public.photo_takes_claim()', '576c2b10fc199f544a4e1c80b8feeaff'),
    ('public.photos_without_record(uuid[])', 'bc78da0c1f59944737e4bb014651fd79'),
    ('public.start_leaving()', 'dda83f7cbe7bec89061b13ca7e040455'),
    ('public.take_upload_claim(uuid,uuid)', 'd406d304934b90dcce0750e0c479bb5e')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname not in ('is_leaving', 'photo_takes_claim', 'photos_without_record', 'start_leaving', 'take_upload_claim')) as functions,
           (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                       || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                       || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                       ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
              and c.relname <> 'leaving_members') as rights,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';'
                       order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal) as triggers,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
            and conrelid <> coalesce(to_regclass('public.leaving_members'), 0)) as constraints
  )
select * from (
  select 1 as n, 'CHANGED: the five functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(proconfig = array['search_path=""'] and md5(prosrc) = body and prosecdef = (fn !~ 'is_leaving\('), false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'a member may only say that they are leaving, only the server may ask for missing records, and nobody calls the rest',
         (select bool_and(coalesce(
                   has_function_privilege('authenticated', oid, 'execute') = (fn ~ 'start_leaving\(')
                   and has_function_privilege('service_role', oid, 'execute') = (fn ~ 'photos_without_record\(')
                   and not has_function_privilege('anon', oid, 'execute'), false)) from made),
         'rights on the functions'
  union all
  select 3, 'CHANGED: the new table is closed to everybody',
         coalesce((select c.relrowsecurity and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner)
                          and not exists (select 1 from pg_policy where polrelid = c.oid)
                   from pg_class c where c.oid = to_regclass('public.leaving_members')), false),
         'leaving_members'
  union all
  select 4, 'its rows go with the account',
         exists (select 1 from pg_constraint where contype = 'f' and confdeltype = 'c' and confrelid = 'public.profiles'::regclass
                   and conrelid = to_regclass('public.leaving_members')),
         'one reference'
  union all
  select 5, 'CHANGED: the count knows how often a key was sent',
         exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.upload_claims') and a.attname = 'times' and a.attnotnull and not a.attisdropped),
         'upload_claims.times'
  union all
  select 6, 'every photograph saved still goes past the count',
         exists (select 1 from pg_trigger t where t.tgrelid = 'public.photos'::regclass and t.tgname = 'photos_claim'
                   and t.tgfoid = to_regprocedure('public.photo_takes_claim()') and t.tgenabled = 'O'),
         'photos_claim'
  union all
  select 7, 'KEEP: photographs', null::boolean,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 8, 'KEEP: every other function, row rule, right, trigger and constraint',
         null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
