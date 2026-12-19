-- READ-ONLY pre-check for 20261219120000_remove_batch_captains.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Rows marked KEEP are for you to keep (they show profile ids, which only you see here): the post-check prints the same
-- seats and counts, and they must match. If this stops with "relation batch_captains does not exist", the migration
-- has already been applied: run the post-check instead.
with
  seat as (select passout_year, profile_id from public.batch_captains),
  fn as (
    select p.proname, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  known (proname, fingerprint) as (
    values
      ('appoint_captain', 'ddcd476e07b1ca516cacb87e1e19d175'),
      ('can_moderate_photo', 'eeeabc0e91aa63cc954b1dc7248a2f9b'),
      ('can_read_photo', 'fd626c3667ef3ac369267f2dd00501f1'),
      ('captain_review_enabled', '117bb69180a1d349cf1cfa2f8062b5dc'),
      ('guard_photo_release', 'd764e30621eab0c4a1b1eb1758d866c7'),
      ('held_photos', 'c6fc873f1c46133b39088e8e41b5ad17'),
      ('remove_photo', '91aeeb0266edd9b83b2b386631621142'),
      ('search_photos', '0ca013e4a43ad3cfdcc9b6e800625ab2')
  ),
  unmatched as (
    select k.proname from known k
    where (select count(*) from fn where fn.proname = k.proname) <> 1
       or not exists (select 1 from fn where fn.proname = k.proname and fn.fingerprint = k.fingerprint)
  ),
  mismatched as (
    select 'role captain, no seat: ' || p.id::text as what from public.profiles p
    where p.role = 'captain' and not exists (select 1 from seat where seat.profile_id = p.id)
    union all
    select 'seat ' || seat.passout_year || ', role ' || p.role::text || ': ' || p.id::text from seat
    join public.profiles p on p.id = seat.profile_id
    where p.role not in ('captain', 'admin')
  ),
  pol as (
    select policyname, qual from pg_policies where schemaname = 'public' and tablename = 'photos'
  )
select * from (
  select 1 as n, 'every non-admin captain has a seat, and every seat of a non-admin belongs to a captain' as "check",
         not exists (select 1 from mismatched) as ok,
         coalesce((select string_agg(what, '; ' order by what) from mismatched), 'none') as detail
  union all
  select 2, 'the eight functions to be replaced are exactly the ones the migration was written against',
         not exists (select 1 from unmatched),
         coalesce((select 'differs: ' || string_agg(proname, ', ' order by proname) from unmatched), 'all match')
  union all
  select 3, 'retired_batch_captains does not exist yet',
         to_regclass('public.retired_batch_captains') is null,
         coalesce(to_regclass('public.retired_batch_captains')::text, 'not there')
  union all
  select 4, 'is_admin() and is_vouched() exist (the new rules call them)',
         (select count(*) from fn where proname in ('is_admin', 'is_vouched')) = 2,
         'found: ' || (select count(*) from fn where proname in ('is_admin', 'is_vouched'))
  union all
  select 5, 'photos_select and photos_moderate call the rules being replaced',
         exists (select 1 from pol where policyname = 'photos_select' and qual like '%can_read_photo%')
           and exists (select 1 from pol where policyname = 'photos_moderate' and qual like '%can_moderate_photo%'),
         coalesce((select string_agg(policyname, ', ' order by policyname) from pol), 'no rules')
  union all
  select 6, 'KEEP: seats (pass-out year and profile id)', null::boolean,
         coalesce((select string_agg(passout_year || ' ' || profile_id::text, '; ' order by passout_year) from seat), 'none')
  union all
  select 7, 'KEEP: held photographs each captain could see', null::boolean,
         coalesce((
           select string_agg(seat.passout_year || '=' || (
             select count(*) from public.photos ph
             join public.profiles up on up.id = ph.uploader_id
             where ph.deleted_at is null and ph.moderation_status <> 'clear'
               and (ph.batch_year = seat.passout_year or up.passout_year = seat.passout_year)
           ), ' ' order by seat.passout_year) from seat), 'none')
  union all
  select 8, 'KEEP: setting (the rollback brings it back off; turn it on again only if this says true)', null::boolean,
         coalesce((select 'captain_review enabled=' || enabled from public.app_flags where key = 'captain_review'), 'captain_review: no row')
  union all
  select 9, 'KEEP: roles', null::boolean,
         'alumnus=' || (select count(*) from public.profiles where role = 'alumnus')
         || ' captain=' || (select count(*) from public.profiles where role = 'captain')
         || ' admin=' || (select count(*) from public.profiles where role = 'admin')
  union all
  select 10, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
         || ' photos=' || (select count(*) from public.photos)
         || ' tags=' || (select count(*) from public.photo_tags)
         || ' notices=' || (select count(*) from public.notifications)
) checks
order by n;
