-- READ-ONLY pre-check for 20261219140000_feed_newest_first.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP row is for you to keep: the post-check prints the same row, and it must match.
-- If rows 2 and 3 say false, the migration has probably been applied already: run the post-check instead.
with
  fn as (
    select p.oid, p.proname, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  )
select * from (
  select 1 as n, 'Phase 4 is applied: can_read_photo is the three-argument rule it wrote, and the old one is gone' as "check",
         (select count(*) from fn where proname = 'can_read_photo') = 1
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a4f70c5ea4ee11bc3ae1bc30c34b7c95'
                         and oid = to_regprocedure('public.can_read_photo(uuid,public.moderation_status,timestamptz)'))
           as ok,
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'no can_read_photo') as detail
  union all
  select 2, 'feed_photos does not exist yet',
         not exists (select 1 from fn where proname = 'feed_photos'),
         'found: ' || (select count(*) from fn where proname = 'feed_photos')
  union all
  select 3, 'photos_feed_order_idx does not exist yet',
         to_regclass('public.photos_feed_order_idx') is null,
         coalesce(to_regclass('public.photos_feed_order_idx')::text, 'not there')
  union all
  select 4, 'search_photos is there (the running app calls it, and the migration leaves it alone)',
         (select count(*) from fn where proname = 'search_photos') = 1,
         'found: ' || (select count(*) from fn where proname = 'search_photos')
  union all
  select 5, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
) checks
order by n;
