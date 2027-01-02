-- READ-ONLY pre-check for 20270106120000_close_old_tag_emails.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something added between the two runs changes them, so
-- apply soon after this).
-- Run it only once the new app is deployed: the app before it still uses what goes.
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  known (fn, body) as (values
    ('public.complete_tag_email(uuid,uuid,text)', '835d1f4c9e8a465bcab89260a26a3805'),
    ('public.forget_tag_notice()', 'abf28e1766b23e2f382025bd8fffa166'),
    ('public.tag_email_candidates(uuid,uuid)', '57df6b7515ed625d03060d41aa26b9bc'),
    ('public.tag_emails_sent_today(uuid)', '28f4dd785c468bfe578c8c10b77ae60d')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname not in ('complete_tag_email', 'forget_tag_notice', 'tag_email_candidates', 'tag_emails_sent_today')) as functions,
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
  select 1 as n, 'the way used before is there, as the repository knows it' as "check",
         (select bool_and(coalesce(md5(prosrc) = body, false)) from made) and (select count(*) from pg_attribute where attrelid = 'public.tag_pace'::regclass and attname in ('day', 'emails') and not attisdropped) = 2 as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'the new way is there, for the server alone',
         coalesce((select has_function_privilege('service_role', o, 'execute') and not has_function_privilege('authenticated', o, 'execute')
                   from (select to_regprocedure('public.claim_tag_emails(uuid)')::oid as o) f where o is not null), false),
         'claim_tag_emails'
  union all
  select 3, 'KEEP: members and their names, vouches, tags and notices',
         null::boolean,
         (select 'members=' || count(*) || ' names=' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
           || (select ' vouches=' || count(*) from public.vouches) || (select ' tags=' || count(*) from public.photo_tags)
           || (select ' notices=' || count(*) from public.notifications)
  union all
  select 4, 'KEEP: every other function, row rule, right, trigger and constraint',
         null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
