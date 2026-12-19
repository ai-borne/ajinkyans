-- READ-ONLY pre-check for 20261219200000_block_tag_email.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP row is for you to keep: the post-check prints the same row, and it must match.
-- If rows 2, 3 and 5 say false, the fix has probably been applied already: run the post-check instead.
-- The INFO row only counts; it never stops you.
with
  fn as (
    select p.oid, p.proname, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig, p.prosecdef,
           array_to_string(p.proconfig, ',') as config, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  notice_rule as (
    select pg_get_expr(pol.polqual, pol.polrelid) as qual
    from pg_policy pol
    where pol.polrelid = 'public.notifications'::regclass and pol.polname = 'notifications_select'
  ),
  tag_trigger as (
    select t.tgenabled
    from pg_trigger t
    where t.tgrelid = 'public.photo_tags'::regclass and t.tgname = 'photo_tags_notify'
      and t.tgfoid = (select oid from fn where proname = 'notify_photo_tag' limit 1)
  ),
  -- The three tag email functions as the hardening migration wrote them; the rollback puts exactly these back.
  emailers as (
    select e.sig, f.oid, coalesce(f.fingerprint = e.fingerprint and f.prosecdef and f.config = 'search_path=""', false) as same
    from (values
      ('complete_tag_email(uuid, text)', '3c87dea840bdfa62c12f2846ad372f9b'),
      ('tag_email_candidates(uuid)', 'da5dd5a5082f6b76d5887a4394bbd860'),
      ('tag_emails_sent_today()', '4dd822109a14e767568158bcc2055f57')
    ) as e(sig, fingerprint)
    left join fn f on f.sig = e.sig
  ),
  email_fns as (
    select * from fn where proname in ('tag_email_candidates', 'tag_emails_sent_today', 'complete_tag_email')
  )
select * from (
  select 1 as n, 'Phase 8 is applied: member_blocks exists, can_read_photo and the notices rule are the ones Phase 8 wrote' as "check",
         to_regclass('public.member_blocks') is not null
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a34ad028677fe7df53df8ae0bbe17102')
           and coalesce((select qual like '%member_blocks%' from notice_rule), false) as ok,
         coalesce(to_regclass('public.member_blocks')::text, 'no member_blocks') || ', can_read_photo '
           || coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'not there') as detail
  union all
  select 2, 'notify_photo_tag is the hardened one, once, security definer with an empty search_path (the rollback puts this back)',
         (select count(*) from fn where proname = 'notify_photo_tag') = 1
           and exists (select 1 from fn where proname = 'notify_photo_tag' and fingerprint = '33292eba3f9bdb80b7d98747821ebc58'
                         and prosecdef and config = 'search_path=""'),
         coalesce((select string_agg(fingerprint || ' ' || coalesce(config, 'no setting'), ', ') from fn
                   where proname = 'notify_photo_tag'), 'not there')
  union all
  select 3, 'the three tag email functions are the hardened ones, one version each, definer with an empty search_path',
         (select bool_and(same) from emailers) and (select count(*) from email_fns) = 3,
         coalesce((select string_agg(sig || ' ' || fingerprint, ', ' order by sig) from email_fns), 'none there')
  union all
  select 4, 'the photo_tags trigger calls notify_photo_tag and is on',
         coalesce((select tgenabled = 'O' from tag_trigger), false),
         coalesce((select 'enabled=' || tgenabled::text from tag_trigger), 'not there')
  union all
  select 5, 'signed-in members may run the three tag email functions; signed-out visitors may not (the rollback puts this back)',
         coalesce((select bool_and(coalesce(has_function_privilege('authenticated', oid, 'execute')
                                            and not has_function_privilege('anon', oid, 'execute'), false)) from emailers), false),
         coalesce((select string_agg(sig || ' authenticated=' || coalesce(has_function_privilege('authenticated', oid, 'execute')::text, '-')
                                     || ' anon=' || coalesce(has_function_privilege('anon', oid, 'execute')::text, '-'), ', ' order by sig)
                   from emailers), 'none')
  union all
  select 6, 'INFO: tag emails still waiting for a member who has blocked the tagger (the fix stops these)', null::boolean,
         case when to_regclass('public.member_blocks') is null then 'member_blocks not there'
              else 'waiting=' || (xpath('/row/n/text()', query_to_xml(
                'select count(*) as n from public.notifications n join public.member_blocks b
                   on b.blocker_id = n.user_id and b.blocked_id = n.actor_id
                 where n.kind = ''photo_tag'' and n.email_status = ''pending''', false, true, '')))[1]::text
         end
  union all
  select 7, 'KEEP: notices by kind and email status', null::boolean,
         'notifications=' || (select count(*) from public.notifications)
         || coalesce(' ' || (select string_agg(kind || ' ' || status || '=' || total, ' ' order by kind, status)
                             from (select kind, coalesce(email_status, 'none') as status, count(*) as total
                                   from public.notifications group by 1, 2) by_kind), '')
) checks
order by n;
