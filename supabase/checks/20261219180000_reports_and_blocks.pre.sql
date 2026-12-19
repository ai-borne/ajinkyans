-- READ-ONLY pre-check for 20261219180000_reports_and_blocks.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP rows are for you to keep: the post-check prints the same rows, and they must match.
-- If rows 2 to 6 say false, the migration has probably been applied already: run the post-check instead.
-- One thing it cannot read: that the app deployed is Phase 5's or later (it calls feed_photos, never search_photos, which
-- this migration drops). Confirm that on the deployed site before applying.
with
  fn as (
    select p.oid, p.proname, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  notice_rule as (
    select pg_get_expr(pol.polqual, pol.polrelid) as qual
    from pg_policy pol
    where pol.polrelid = 'public.notifications'::regclass and pol.polname = 'notifications_select'
  ),
  added as (
    select unnest(array['public.photo_reports', 'public.photo_report_holds', 'public.member_blocks']) as name
  )
select * from (
  select 1 as n, 'Phase 6 is applied: photo_like_summary and notify_photo_like are the ones Phase 6 wrote' as "check",
         exists (select 1 from fn where proname = 'photo_like_summary' and fingerprint = '57029184ada6d48215fb33fedbc39332')
           and exists (select 1 from fn where proname = 'notify_photo_like' and fingerprint = '0a9141bfef883bd9bb52ff92d3ceecba')
           as ok,
         coalesce((select string_agg(proname || '=' || fingerprint, ', ' order by proname) from fn
                   where proname in ('photo_like_summary', 'notify_photo_like')), 'neither is there') as detail
  union all
  select 2, 'can_read_photo is the one Phase 4 wrote, once (the rollback puts exactly this back)',
         (select count(*) from fn where proname = 'can_read_photo') = 1
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a4f70c5ea4ee11bc3ae1bc30c34b7c95'),
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'not there')
  union all
  select 3, 'notifications_select is the original rule: a member reads their own notices',
         coalesce((select qual = '(user_id = auth.uid())' from notice_rule), false),
         coalesce((select qual from notice_rule), 'not there')
  union all
  select 4, 'search_photos (as Phase 4 left it) and photos_capture_order_idx are there, for the migration to take away',
         (select count(*) from fn where proname = 'search_photos') = 1
           and exists (select 1 from fn where proname = 'search_photos' and fingerprint = 'a90257de8b4914937a1738a039bf592b')
           and to_regclass('public.photos_capture_order_idx') is not null,
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'search_photos'), 'no search_photos') || ', '
           || coalesce(to_regclass('public.photos_capture_order_idx')::text, 'no index')
  union all
  select 5, 'photo_reports, photo_report_holds, member_blocks and the report_reason type do not exist yet',
         not exists (select 1 from added where to_regclass(name) is not null) and to_regtype('public.report_reason') is null,
         coalesce((select string_agg(name, ', ') from added where to_regclass(name) is not null), 'none') || ', type '
           || coalesce(to_regtype('public.report_reason')::text, 'not there')
  union all
  select 6, 'resolve_photo_report, note_photo_report and enforce_report_cap do not exist yet',
         not exists (select 1 from fn where proname in ('resolve_photo_report', 'note_photo_report', 'enforce_report_cap')),
         'found: ' || (select count(*) from fn where proname in ('resolve_photo_report', 'note_photo_report', 'enforce_report_cap'))
  union all
  select 7, 'no report notice exists yet (the rollback removes notices of these two kinds)',
         not exists (select 1 from public.notifications where kind in ('photo_report', 'photo_report_hold')),
         'found: ' || (select count(*) from public.notifications where kind in ('photo_report', 'photo_report_hold'))
  union all
  select 8, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' held=' || (select count(*) from public.photos where deleted_at is null and moderation_status <> 'clear')
  union all
  select 9, 'KEEP: notices', null::boolean,
         'notifications=' || (select count(*) from public.notifications)
         || coalesce(' ' || (select string_agg(kind || '=' || total, ' ' order by kind)
                             from (select kind, count(*) as total from public.notifications group by kind) by_kind), '')
) checks
order by n;
