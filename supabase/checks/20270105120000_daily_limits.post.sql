-- READ-ONLY post-check for 20270105120000_daily_limits.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied, or not all of it.
with
  known (fn, body) as (values
    ('public.choose_notifications(boolean)', '16ba710eb6391f5f6785753e1b0ba564'),
    ('public.claim_tag_emails(uuid)', '4d0d2106538eb764e88d9acecbca6787'),
    ('public.count_today(uuid,text)', '995739badb00d6ab7654af87ab64c4e9'),
    ('public.guard_name()', '9cae888d7a5f148ca5121901a4713d52'),
    ('public.my_notification_choices()', 'fd082f648f1d0f04e89253c83725be25'),
    ('public.tag_emails_failed(uuid[])', '9e9ce2dae8c125b54d301623bc14e53d'),
    ('public.used_today(uuid,text)', '0ec37ba1e339ef3d41870ed867dc14b7'),
    ('public.vouch_by_server(uuid,uuid,text)', '7e0162febb7a7babff48309d19b1b5e7'),
    ('public.wants_tag_email(uuid)', '6c9aeb7a18153ef4aad3ab0438504d4c')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname not in ('choose_notifications', 'claim_tag_emails', 'count_today', 'guard_name', 'my_notification_choices', 'tag_emails_failed', 'used_today', 'vouch_by_server', 'wants_tag_email')) as functions,
           (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                       || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                       || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                       ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
              and c.relname not in ('daily_counts', 'notification_choices')) as rights,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';'
                       order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('profiles_own_name')) as triggers,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
            and conrelid not in (coalesce(to_regclass('public.daily_counts'), 0), coalesce(to_regclass('public.notification_choices'), 0))) as constraints
  )
select * from (
  select 1 as n, 'CHANGED: the nine functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(proconfig = array['search_path=""'] and md5(prosrc) = body
                   and prosecdef = (fn !~ '(count_today|used_today|wants_tag_email)\('), false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'members alone may read and make their own choice, the server alone claims emails and vouches, and nobody calls the rest',
         (select bool_and(coalesce(
                   has_function_privilege('authenticated', oid, 'execute') = (fn ~ '(my_notification_choices|choose_notifications)\(')
                   and has_function_privilege('service_role', oid, 'execute') = (fn ~ '(claim_tag_emails|tag_emails_failed|vouch_by_server)\(')
                   and not has_function_privilege('anon', oid, 'execute'), false)) from made),
         'rights on the functions'
  union all
  select 3, 'CHANGED: the two new tables are closed to everybody',
         (select count(*) = 2 and bool_and(c.relrowsecurity and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner))
            from pg_class c where c.oid in (to_regclass('public.daily_counts'), to_regclass('public.notification_choices')))
           and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.daily_counts'), to_regclass('public.notification_choices'))),
         'daily_counts, notification_choices'
  union all
  select 4, 'their rows go with the account',
         (select count(*) = 2 and bool_and(confdeltype = 'c') from pg_constraint
            where contype = 'f' and conrelid in (to_regclass('public.daily_counts'), to_regclass('public.notification_choices'))),
         'two references'
  union all
  select 5, 'CHANGED: a new name is looked at before it is saved',
         exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_own_name' and tgenabled = 'O')
           and to_regclass('public.profiles_name_key_idx') is not null,
         'profiles_own_name, profiles_name_key_idx'
  union all
  select 6, 'CHANGED: every function in public has a fixed search path',
         not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c(setting) where c.setting ~ '^search_path=')
                         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e'))
           and coalesce((select proconfig = array['search_path=""'] from pg_proc where oid = to_regprocedure('public.utc_day_start()')), false),
         'utc_day_start'
  union all
  select 7, 'KEEP: members and their names, vouches, tags and notices',
         null::boolean,
         (select 'members=' || count(*) || ' names=' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
           || (select ' vouches=' || count(*) from public.vouches) || (select ' tags=' || count(*) from public.photo_tags)
           || (select ' notices=' || count(*) from public.notifications)
  union all
  select 8, 'KEEP: every other function, row rule, right, trigger and constraint',
         null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
