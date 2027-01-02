-- READ-ONLY pre-check for 20270105120000_daily_limits.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something added between the two runs changes them, so
-- apply soon after this).
-- The two COUNT rows are for information: names that are there already stay as they are, whatever the numbers say.
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  known (fn, body) as (values
    ('public.vouch_by_server(uuid,uuid,text)', 'a67742eb598c2c2ce486c3dc8d0f8133'),
    ('public.utc_day_start()', '21b1c9bbe2472748ac1ba985c213d0d9')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  names as (select id, role, lower(username) as name, lower(translate(username, ' .-', '')) as name_key from public.profiles),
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
  select 1 as n, 'the two functions it changes are the ones the repository knows' as "check",
         (select bool_and(coalesce(md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nothing of this change is there yet',
         to_regclass('public.daily_counts') is null and to_regclass('public.notification_choices') is null and to_regclass('public.profiles_name_key_idx') is null
           and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                             and p.proname in ('choose_notifications', 'claim_tag_emails', 'count_today', 'guard_name', 'my_notification_choices', 'tag_emails_failed', 'used_today', 'wants_tag_email')),
         'two tables, eight functions, one index'
  union all
  select 3, 'the migration before it is applied: tags can be removed',
         to_regclass('public.tag_pace') is not null and to_regprocedure('public.remove_tag(uuid, uuid)') is not null,
         '20270104120000_remove_tags'
  union all
  select 4, 'COUNT: names that differ from another only by dots, hyphens, spaces or capitals',
         null::boolean,
         (select count(*) || ' of ' || (select count(*) from names) from names n where exists (select 1 from names o where o.name_key = n.name_key and o.id <> n.id))
  union all
  select 5, 'COUNT: names with a word that is kept for admins, whose member is no admin',
         null,
         (select count(*)::text from names n where n.role <> 'admin' and (n.name ~ ('(^|[^a-z])' || '(ajinkyans|admin|founder|moderator|support)' || '([^a-z]|$)') or n.name_key ~ ('^' || '(ajinkyans|admin|founder|moderator|support)' || '$')))
  union all
  select 6, 'KEEP: members and their names, vouches, tags and notices',
         null,
         (select 'members=' || count(*) || ' names=' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
           || (select ' vouches=' || count(*) from public.vouches) || (select ' tags=' || count(*) from public.photo_tags)
           || (select ' notices=' || count(*) from public.notifications)
  union all
  select 7, 'KEEP: every other function, row rule, right, trigger and constraint',
         null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
