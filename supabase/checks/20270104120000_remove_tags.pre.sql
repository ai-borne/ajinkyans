-- READ-ONLY pre-check for 20270104120000_remove_tags.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something added between the two runs changes row 4, so
-- apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  known (fn, body) as (values
    ('public.may_read_members()', '3dbbeb2977a27d5210da746f4d520e0b'),
    ('public.notify_photo_tag()', '92c6bdbb3eb4b58832c51cdca6bed679'),
    ('public.tag_email_candidates(uuid,uuid)', 'e2e64164f82876dde54ddf3d8405ff2e'),
    ('public.tag_emails_sent_today(uuid)', '4a136c94a96a2f9a927359a910125184')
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
  select 1 as n, 'the four functions it writes again are the ones the repository knows' as "check",
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nothing of this change is there yet',
         to_regclass('public.tags_taken_off') is null and to_regclass('public.tag_pace') is null and to_regclass('public.notifications_tag_idx') is null
           and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                             and p.proname in ('remove_tag', 'removable_tags', 'keep_tag_off', 'forget_tag_notice')),
         'two tables, four functions, one index'
  union all
  select 3, 'the migration before it is applied: the lists give the number of a tag that no member has',
         (select count(*) = 2 and bool_and(p.prosrc ~ 'coalesce\(tagged\.username, t\.school_number\)')
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('feed_posts', 'feed_photos')),
         'feed_photos, feed_posts'
  union all
  select 4, 'KEEP: members, photographs, tags and notices', null::boolean,
         (select 'members=' || count(*) from public.profiles) || (select ' photographs=' || count(*) from public.photos)
           || (select ' tags=' || count(*) from public.photo_tags) || (select ' notices=' || count(*) from public.notifications)
  union all
  select 5, 'KEEP: every other function, row rule, right, trigger and constraint', null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights || ' triggers ' || triggers || ' constraints ' || constraints from shape)
) checks
order by n;
