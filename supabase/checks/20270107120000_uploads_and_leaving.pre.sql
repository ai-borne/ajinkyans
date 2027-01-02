-- READ-ONLY pre-check for 20270107120000_uploads_and_leaving.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added between the two runs changes them, so
-- apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  known (fn, body) as (values
    ('public.photo_takes_claim()', '94d12a2bd8af49db46f8b54466b37158'),
    ('public.take_upload_claim(uuid,uuid)', 'abad3559d003d5c35ec06bd553a6e8d7')
  ),
  made as (select k.*, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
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
  select 1 as n, 'the two functions it changes are the ones the repository knows' as "check",
         (select bool_and(coalesce(md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nothing of this change is there yet',
         to_regclass('public.leaving_members') is null
           and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('is_leaving', 'photos_without_record', 'start_leaving'))
           and not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.upload_claims') and a.attname = 'times' and not a.attisdropped),
         'one table, three functions, one column'
  union all
  select 3, 'the migration before it is applied: the daily limits',
         to_regclass('public.daily_counts') is not null and to_regprocedure('public.claim_tag_emails(uuid)') is not null,
         '20270105120000_daily_limits'
  union all
  select 4, 'KEEP: photographs', null::boolean,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 5, 'KEEP: every other function, row rule, right, trigger and constraint',
         null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
