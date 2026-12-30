-- READ-ONLY pre-check for 20270108120000_kept_photos_and_sign_outs.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if one says false, stop and tell Claude before applying. Row 4 above all: without that
-- right the server could not finish a sign-out.
-- Keep the KEEP row: the post-check prints the same one, and they must match.
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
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
  select 1 as n, 'the function it changes is the one the repository knows' as "check",
         coalesce((select md5(prosrc) from pg_proc where oid = to_regprocedure('public.may_read_members()')) = 'b3b701275846f6e11b38001c22ec3c0b', false) as ok,
         'may_read_members' as detail
  union all
  select 2, 'nothing of this change is there yet',
         not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('end_sign_ins', 'photos_not_shown')),
         'two functions'
  union all
  select 3, 'the three migrations before it are applied',
         to_regclass('public.daily_counts') is not null and to_regprocedure('public.photos_without_record(uuid[])') is not null
           and to_regprocedure('public.tag_email_candidates(uuid)') is null,
         '20270105120000, 20270107120000, 20270106120000'
  union all
  select 4, 'whoever applies this may look sign-ins up and end them, and each has the time when it began',
         has_table_privilege('auth.sessions', 'select') and has_table_privilege('auth.sessions', 'delete')
           and (select rolbypassrls or rolsuper from pg_roles where rolname = current_user)
           and exists (select 1 from pg_attribute where attrelid = to_regclass('auth.sessions') and attname = 'created_at' and atttypid = 'timestamptz'::regtype),
         current_user::text
  union all
  select 5, 'what renews a sign-in goes with it, and so does everything else that hangs on it',
         exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('auth.sessions') and conrelid = to_regclass('auth.refresh_tokens'))
           and not exists (select 1 from pg_constraint where contype = 'f' and confrelid = to_regclass('auth.sessions') and confdeltype <> 'c'),
         coalesce((select string_agg(conrelid::regclass::text || ' ' || confdeltype::text, ', ' order by conrelid::regclass::text) from pg_constraint
                   where contype = 'f' and confrelid = to_regclass('auth.sessions')), 'none')
  union all
  select 6, 'KEEP: every other function, row rule, right, trigger and constraint', null::boolean,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
