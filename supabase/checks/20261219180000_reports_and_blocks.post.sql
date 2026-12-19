-- READ-ONLY post-check for 20261219180000_reports_and_blocks.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 8 say false, the migration has not been applied.
-- Privileges are read as Postgres writes them: r = read, a = add, d = remove, w = change; rule kinds likewise.
with
  fn as (
    select p.oid, p.proname, p.prosecdef, p.proconfig, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  added as (
    select name, to_regclass(name) as oid
    from unnest(array['public.photo_reports', 'public.photo_report_holds', 'public.member_blocks']) as name
  ),
  -- Who other than the owner holds a right on each new table, or on one of its columns, and which.
  table_rights as (
    select a.name, split_part(r::text, '/', 1) as item
    from added a join pg_class c on c.oid = a.oid, unnest(coalesce(c.relacl, '{}')) r
    where split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)
  ),
  column_rights as (
    select a.name, att.attname::text as col, split_part(r::text, '/', 1) as item
    from added a join pg_attribute att on att.attrelid = a.oid, unnest(coalesce(att.attacl, '{}')) r
    where att.attnum > 0 and not att.attisdropped
  ),
  rights as (
    select a.name,
           coalesce((select string_agg(item, ' ' order by item) from table_rights t where t.name = a.name), '') || ' | '
           || coalesce((select string_agg(col || ' ' || item, ' ' order by col) from column_rights c where c.name = a.name), '')
             as list
    from added a
  ),
  rules as (
    select a.name,
           string_agg(pol.polname || ':' || pol.polcmd::text || ':'
                      || array_to_string(array(select rolname from pg_roles where oid = any(pol.polroles)), ','), ' '
                      order by pol.polname) as list
    from added a join pg_policy pol on pol.polrelid = a.oid
    group by a.name
  ),
  written as (
    select * from (values
      ('resolve_photo_report', 'a7517398100267757ecbb55250ca7bff'),
      ('note_photo_report', '03145ff5442433fcc847e74979225c99'),
      ('enforce_report_cap', 'b261e9c012a8cac7f723cc4fe595c405')
    ) as w(proname, fingerprint)
  ),
  callers as (
    select role, w.proname, coalesce(has_function_privilege(role, f.oid, 'execute'), false) as may
    from unnest(array['authenticated', 'anon', 'service_role']) as role, written w join fn f on f.proname = w.proname
  ),
  everyone as (
    select exists (
      select 1 from fn f join written w on w.proname = f.proname, aclexplode(coalesce(
        (select proacl from pg_proc where oid = f.oid), acldefault('f', (select proowner from pg_proc where oid = f.oid)))) a
      where a.grantee = 0
    ) as may
  ),
  notice_rule as (
    select pg_get_expr(pol.polqual, pol.polrelid) as qual
    from pg_policy pol
    where pol.polrelid = 'public.notifications'::regclass and pol.polname = 'notifications_select'
  ),
  report_triggers as (
    select string_agg(t.tgname || ':' || t.tgtype::text || ':' || t.tgenabled::text || ':' || p.proname, ' ' order by t.tgname) as list
    from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = (select oid from added where name = 'public.photo_reports') and not t.tgisinternal
  ),
  counted as (
    -- Counted only once each table is known to be there.
    select a.name,
           case when a.oid is null then null
                else (xpath('/row/n/text()', query_to_xml('select count(*) as n from ' || a.name, false, true, '')))[1]::text::bigint
           end as total
    from added a
  )
select * from (
  select 1 as n, 'the three new tables exist with row security on and forced, and report_reason has the four reasons in order' as "check",
         (select count(*) from added a join pg_class c on c.oid = a.oid where c.relrowsecurity and c.relforcerowsecurity) = 3
           and coalesce((select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e
                         where e.enumtypid = to_regtype('public.report_reason')), '{}')
               = array['not_from_school', 'offensive', 'privacy', 'other']
           as ok,
         coalesce((select string_agg(a.name || ' on=' || c.relrowsecurity || ' forced=' || c.relforcerowsecurity, ', ')
                   from added a join pg_class c on c.oid = a.oid), 'none there') as detail
  union all
  select 2, 'the rules: members add reports, admins read them and the holds; each member reads, adds and removes only their own blocks',
         coalesce((select list from rules where name = 'public.photo_reports'), '')
             = 'photo_reports_insert:a:authenticated photo_reports_select:r:authenticated'
           and coalesce((select list from rules where name = 'public.photo_report_holds'), '')
             = 'photo_report_holds_select:r:authenticated'
           and coalesce((select list from rules where name = 'public.member_blocks'), '')
             = 'member_blocks_delete:d:authenticated member_blocks_insert:a:authenticated member_blocks_select:r:authenticated',
         coalesce((select string_agg(list, ' / ' order by name) from rules), 'no rules')
  union all
  select 3, 'members may read reports and holds, add a report with photo, reason and note only, and add or remove a block by blocked_id; nobody else holds a right',
         coalesce((select list from rights where name = 'public.photo_reports'), '')
             = 'authenticated=r | note authenticated=a photo_id authenticated=a reason authenticated=a'
           and coalesce((select list from rights where name = 'public.photo_report_holds'), '') = 'authenticated=r | '
           and coalesce((select list from rights where name = 'public.member_blocks'), '')
             = 'authenticated=d | blocked_id authenticated=ar blocker_id authenticated=r created_at authenticated=r',
         coalesce((select string_agg(name || ': ' || list, ' / ' order by name) from rights), 'none')
  union all
  select 4, 'the three functions exist once each, with the bodies the migration wrote, as owner with an empty search_path; the two triggers fire on each new report',
         (select count(*) from fn f join written w on w.proname = f.proname
           where f.fingerprint = w.fingerprint and f.prosecdef and f.proconfig = array['search_path=""']) = 3
           and (select count(*) from fn where proname in (select proname from written)) = 3
           and coalesce((select list from report_triggers), '')
             = 'photo_reports_cap:7:O:enforce_report_cap photo_reports_note:5:O:note_photo_report',
         coalesce((select string_agg(proname || '=' || fingerprint, ', ' order by proname) from fn
                   where proname in (select proname from written)), 'not there') || ' | '
           || coalesce((select list from report_triggers), 'no triggers')
  union all
  select 5, 'only authenticated may call resolve_photo_report (it checks for an admin); nobody may call the trigger functions; nothing to everyone',
         (select count(*) from callers) = 9
           and (select may from callers where role = 'authenticated' and proname = 'resolve_photo_report')
           and not exists (select 1 from callers where may and not (role = 'authenticated' and proname = 'resolve_photo_report'))
           and not (select may from everyone),
         coalesce((select string_agg(role || ' ' || proname || '=' || may, ' ' order by role, proname) from callers), 'none')
           || ' everyone=' || (select may from everyone)
  union all
  select 6, 'can_read_photo is the one Phase 8 wrote, and the notices rule also hides notices from blocked members',
         (select count(*) from fn where proname = 'can_read_photo') = 1
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a34ad028677fe7df53df8ae0bbe17102')
           and coalesce((select qual like '((user_id = ( SELECT auth.uid() AS uid)) AND (NOT (EXISTS ( SELECT 1%member_blocks b%'
                                      and qual like '%b.blocker_id = ( SELECT auth.uid() AS uid)%'
                                      and qual like '%b.blocked_id = notifications.actor_id%'
                         from notice_rule), false),
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'no read rule') || ' | '
           || coalesce((select qual from notice_rule), 'no notices rule')
  union all
  select 7, 'search_photos and photos_capture_order_idx are gone; feed_photos is still the one Phase 5 wrote',
         not exists (select 1 from fn where proname = 'search_photos')
           and to_regclass('public.photos_capture_order_idx') is null
           and exists (select 1 from fn where proname = 'feed_photos' and fingerprint = '5645f730a2a614acee3cec89286a484b'),
         'search_photos=' || (select count(*) from fn where proname = 'search_photos') || ' index='
           || coalesce(to_regclass('public.photos_capture_order_idx')::text, 'gone')
  union all
  select 8, 'one open report per member per photograph, and the indexes for the daily cap, a photograph''s reports and blocks',
         coalesce(pg_get_indexdef(to_regclass('public.photo_reports_open_once_idx'))
                  like '%UNIQUE INDEX%(photo_id, reporter_id) WHERE (resolved_at IS NULL)', false)
           and coalesce(pg_get_indexdef(to_regclass('public.photo_reports_reporter_day_idx')) like '%(reporter_id, created_at DESC)', false)
           and coalesce(pg_get_indexdef(to_regclass('public.photo_reports_photo_idx')) like '%(photo_id)', false)
           and coalesce(pg_get_indexdef(to_regclass('public.member_blocks_blocked_idx')) like '%(blocked_id)', false),
         coalesce(pg_get_indexdef(to_regclass('public.photo_reports_open_once_idx')), 'no one-open-report index')
  union all
  select 9, 'the new tables start empty, and there is no report notice yet',
         (select count(*) from counted where total = 0) = 3
           and not exists (select 1 from public.notifications where kind in ('photo_report', 'photo_report_hold')),
         coalesce((select string_agg(name || '=' || coalesce(total::text, 'not there'), ' ' order by name) from counted), '')
  union all
  select 10, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' held=' || (select count(*) from public.photos where deleted_at is null and moderation_status <> 'clear')
  union all
  select 11, 'KEEP: notices', null::boolean,
         'notifications=' || (select count(*) from public.notifications)
         || coalesce(' ' || (select string_agg(kind || '=' || total, ' ' order by kind)
                             from (select kind, count(*) as total from public.notifications group by kind) by_kind), '')
) checks
order by n;
