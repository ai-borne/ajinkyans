-- READ-ONLY post-check for 20261219200000_block_tag_email.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP row must equal the pre-check's.
-- If rows 1, 2 and 4 say false, the fix has not been applied. The INFO row only counts; it never stops you.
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
  -- The three tag email functions as this migration writes them: each names the tagger the server checked.
  emailers as (
    select e.sig, f.oid, coalesce(f.fingerprint = e.fingerprint and f.prosecdef and f.config = 'search_path=""', false) as same
    from (values
      ('complete_tag_email(uuid, uuid, text)', '835d1f4c9e8a465bcab89260a26a3805'),
      ('tag_email_candidates(uuid, uuid)', 'e2e64164f82876dde54ddf3d8405ff2e'),
      ('tag_emails_sent_today(uuid)', '4a136c94a96a2f9a927359a910125184')
    ) as e(sig, fingerprint)
    left join fn f on f.sig = e.sig
  ),
  email_fns as (
    select * from fn where proname in ('tag_email_candidates', 'tag_emails_sent_today', 'complete_tag_email')
  )
select * from (
  select 1 as n, 'notify_photo_tag is the fixed one, once, security definer with an empty search_path' as "check",
         (select count(*) from fn where proname = 'notify_photo_tag') = 1
           and exists (select 1 from fn where proname = 'notify_photo_tag' and fingerprint = '92c6bdbb3eb4b58832c51cdca6bed679'
                         and prosecdef and config = 'search_path=""') as ok,
         coalesce((select string_agg(fingerprint || ' ' || coalesce(config, 'no setting'), ', ') from fn
                   where proname = 'notify_photo_tag'), 'not there') as detail
  union all
  select 2, 'the three tag email functions are the new ones naming the tagger, one version each (the old ones are gone)',
         (select bool_and(same) from emailers) and (select count(*) from email_fns) = 3,
         coalesce((select string_agg(sig || ' ' || fingerprint, ', ' order by sig) from email_fns), 'none there')
  union all
  select 3, 'the photo_tags trigger still calls notify_photo_tag and is on',
         coalesce((select tgenabled = 'O' from tag_trigger), false),
         coalesce((select 'enabled=' || tgenabled::text from tag_trigger), 'not there')
  union all
  select 4, 'only the service role may run the three tag email functions: not signed-in members, not signed-out visitors',
         coalesce((select bool_and(coalesce(has_function_privilege('service_role', oid, 'execute')
                                            and not has_function_privilege('authenticated', oid, 'execute')
                                            and not has_function_privilege('anon', oid, 'execute'), false)) from emailers), false),
         coalesce((select string_agg(sig || ' service_role=' || coalesce(has_function_privilege('service_role', oid, 'execute')::text, '-')
                                     || ' authenticated=' || coalesce(has_function_privilege('authenticated', oid, 'execute')::text, '-')
                                     || ' anon=' || coalesce(has_function_privilege('anon', oid, 'execute')::text, '-'), ', ' order by sig)
                   from emailers), 'none')
  union all
  select 5, 'Phase 8 is untouched: member_blocks, can_read_photo and the notices rule are the ones Phase 8 wrote',
         to_regclass('public.member_blocks') is not null
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a34ad028677fe7df53df8ae0bbe17102')
           and coalesce((select qual like '%member_blocks%' from notice_rule), false),
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'not there')
  union all
  select 6, 'INFO: tag emails still waiting for a member who has blocked the tagger (none of these will now go)', null::boolean,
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
