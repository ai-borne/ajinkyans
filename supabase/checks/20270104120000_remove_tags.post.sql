-- READ-ONLY post-check for 20270104120000_remove_tags.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If every row says false, the migration has not been applied.
with
  known (fn, body) as (values
    ('public.forget_tag_notice()', 'abf28e1766b23e2f382025bd8fffa166'),
    ('public.keep_tag_off()', '43f4108d6d0cdcfed2de13e3b31ffd3d'),
    ('public.may_read_members()', 'b3b701275846f6e11b38001c22ec3c0b'),
    ('public.notify_photo_tag()', 'b8cedc6af29cb1d9ec3ab00bf61f99c3'),
    ('public.removable_tags(uuid)', 'b8ede0c845b102f83748385bcb54289e'),
    ('public.remove_tag(uuid,uuid)', 'a33a27963c404c2b5eaf1c7084e86a00'),
    ('public.tag_email_candidates(uuid,uuid)', '57df6b7515ed625d03060d41aa26b9bc'),
    ('public.tag_emails_sent_today(uuid)', '28f4dd785c468bfe578c8c10b77ae60d')
  ),
  made as (select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not in ('forget_tag_notice', 'keep_tag_off', 'may_read_members', 'notify_photo_tag', 'removable_tags', 'remove_tag', 'tag_email_candidates', 'tag_emails_sent_today')) as functions,
           (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                       || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                       || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                       ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
              and c.relname not in ('tags_taken_off', 'tag_pace')) as rights,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';'
                       order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('photo_tags_stay_off', 'photo_tags_forget_notice')) as triggers,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'admin_actions_action'
              and conrelid not in (coalesce(to_regclass('public.tags_taken_off'), 0), coalesce(to_regclass('public.tag_pace'), 0))) as constraints
  )
select * from (
  select 1 as n, 'CHANGED: the eight functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'members alone may ask for and remove tags, the server alone picks emails, and nobody calls the rest',
         (select bool_and(coalesce(
                   has_function_privilege('authenticated', oid, 'execute') = (fn ~ '(removable_tags|remove_tag|may_read_members)\(')
                   and has_function_privilege('service_role', oid, 'execute') = (fn ~ '(tag_email_candidates|tag_emails_sent_today)\(')
                   and not has_function_privilege('anon', oid, 'execute'), false))
            from made where fn !~ 'notify_photo_tag'),
         'rights on the functions'
  union all
  select 3, 'CHANGED: the two new tables are closed to everybody',
         (select count(*) = 2 and bool_and(c.relrowsecurity and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner))
            from pg_class c where c.oid in (to_regclass('public.tags_taken_off'), to_regclass('public.tag_pace')))
           and not exists (select 1 from pg_policy where polrelid in (to_regclass('public.tags_taken_off'), to_regclass('public.tag_pace'))),
         'tags_taken_off, tag_pace'
  union all
  select 4, 'their rows go with the photograph and with the account',
         (select count(*) = 3 and bool_and(confdeltype = 'c') from pg_constraint
            where contype = 'f' and conrelid in (to_regclass('public.tags_taken_off'), to_regclass('public.tag_pace'))),
         'three references'
  union all
  select 5, 'CHANGED: both triggers on the tags are there and on',
         (select count(*) = 2 and bool_and(tgenabled = 'O') from pg_trigger
            where tgrelid = 'public.photo_tags'::regclass and tgname in ('photo_tags_stay_off', 'photo_tags_forget_notice')),
         'photo_tags_forget_notice, photo_tags_stay_off'
  union all
  select 6, 'CHANGED: the record of admin actions knows a removed tag',
         coalesce((select pg_get_constraintdef(oid) ~ 'tag_removed' from pg_constraint
                     where conrelid = 'public.admin_actions'::regclass and conname = 'admin_actions_action'), false),
         'admin_actions_action'
  union all
  select 7, 'members still cannot take away or change a tag in the table itself',
         not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) r
                      where c.oid = 'public.photo_tags'::regclass and r.grantee <> c.relowner and r.privilege_type ~ '^(DEL|UPD|TRU)')
           and not exists (select 1 from pg_attribute t cross join lateral aclexplode(t.attacl) r where t.attrelid = 'public.photo_tags'::regclass and r.privilege_type ~ '^UPD')
           and to_regclass('public.notifications_tag_idx') is not null,
         'rights on photo_tags, and the index notifications_tag_idx'
  union all
  select 8, 'KEEP: members, photographs, tags and notices', null::boolean,
         (select 'members=' || count(*) from public.profiles) || (select ' photographs=' || count(*) from public.photos)
           || (select ' tags=' || count(*) from public.photo_tags) || (select ' notices=' || count(*) from public.notifications)
  union all
  select 9, 'KEEP: every other function, row rule, right, trigger and constraint', null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
