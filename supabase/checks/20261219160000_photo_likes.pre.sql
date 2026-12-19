-- READ-ONLY pre-check for 20261219160000_photo_likes.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP rows are for you to keep: the post-check prints the same rows, and they must match.
-- If rows 2 to 5 say false, the migration has probably been applied already: run the post-check instead.
with
  fn as (
    select p.oid, p.proname, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  actor_rule as (
    select c.confdeltype::text as on_delete
    from pg_constraint c
    where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_actor_id_fkey'
  )
select * from (
  select 1 as n, 'Phase 5 is applied: feed_photos and can_read_photo are the ones Phases 4 and 5 wrote' as "check",
         exists (select 1 from fn where proname = 'feed_photos' and fingerprint = '5645f730a2a614acee3cec89286a484b')
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a4f70c5ea4ee11bc3ae1bc30c34b7c95')
           and (select count(*) from fn where proname in ('feed_photos', 'can_read_photo')) = 2
           as ok,
         coalesce((select string_agg(proname || '=' || fingerprint, ', ' order by proname) from fn
                   where proname in ('feed_photos', 'can_read_photo')), 'neither is there') as detail
  union all
  select 2, 'photo_likes does not exist yet',
         to_regclass('public.photo_likes') is null,
         coalesce(to_regclass('public.photo_likes')::text, 'not there')
  union all
  select 3, 'photo_like_summary and notify_photo_like do not exist yet',
         not exists (select 1 from fn where proname in ('photo_like_summary', 'notify_photo_like')),
         'found: ' || (select count(*) from fn where proname in ('photo_like_summary', 'notify_photo_like'))
  union all
  select 4, 'notifications_photo_like_once_idx does not exist yet',
         to_regclass('public.notifications_photo_like_once_idx') is null,
         coalesce(to_regclass('public.notifications_photo_like_once_idx')::text, 'not there')
  union all
  select 5, 'notifications_actor_id_fkey is the original rule: does not cascade (removal code a)',
         coalesce((select on_delete = 'a' from actor_rule), false),
         coalesce((select 'removal code ' || on_delete from actor_rule), 'not there')
  union all
  select 6, 'no notice of kind photo_like exists yet (the new unique rule could not be built over duplicates)',
         not exists (select 1 from public.notifications where kind = 'photo_like'),
         'found: ' || (select count(*) from public.notifications where kind = 'photo_like')
  union all
  select 7, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
  union all
  select 8, 'KEEP: notices', null::boolean,
         'notifications=' || (select count(*) from public.notifications)
         || coalesce(' ' || (select string_agg(kind || '=' || total, ' ' order by kind)
                             from (select kind, count(*) as total from public.notifications group by kind) by_kind), '')
) checks
order by n;
