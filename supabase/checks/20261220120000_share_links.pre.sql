-- READ-ONLY pre-check for 20261220120000_share_links.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP rows are for you to keep: the post-check prints the same rows, and they must match.
-- If row 4 says false, the migration has probably been applied already: run the post-check instead.
with
  fn as (
    select p.oid, p.proname, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig, p.prosecdef,
           array_to_string(p.proconfig, ',') as config, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  added as (
    select name from unnest(array['share_links', 'share_link_live', 'shared_photos', 'share_link_header']) as name
  ),
  found as (
    select name from added where to_regclass('public.' || name) is not null
    union all
    select name from added a where exists (select 1 from fn where proname = a.name)
    union all
    select 'share_kind' where to_regtype('public.share_kind') is not null
  )
select * from (
  select 1 as n, 'Phase 8 is applied: member_blocks exists and can_read_photo is the one Phase 8 wrote' as "check",
         to_regclass('public.member_blocks') is not null
           and (select count(*) from fn where proname = 'can_read_photo') = 1
           and exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a34ad028677fe7df53df8ae0bbe17102') as ok,
         coalesce(to_regclass('public.member_blocks')::text, 'no member_blocks') || ', can_read_photo '
           || coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'can_read_photo'), 'not there') as detail
  union all
  select 2, 'Phase 8b is applied: tag_email_candidates names the tagger and is the one Phase 8b wrote',
         exists (select 1 from fn where sig = 'tag_email_candidates(uuid, uuid)' and fingerprint = 'e2e64164f82876dde54ddf3d8405ff2e'),
         coalesce((select string_agg(sig || ' ' || fingerprint, ', ') from fn where proname = 'tag_email_candidates'), 'not there')
  union all
  select 3, 'the whole-archive family link is there and untouched: archive_glance, glance_guesses, and glance_photos as hardened',
         to_regclass('public.archive_glance') is not null and to_regclass('public.glance_guesses') is not null
           and exists (select 1 from fn where proname = 'glance_photos' and fingerprint = '1a7a1d612a88b23d2078c2b628f02913'
                         and prosecdef and config = 'search_path=""'),
         coalesce((select string_agg(fingerprint || ' ' || coalesce(config, 'no setting'), ', ') from fn
                   where proname = 'glance_photos'), 'no glance_photos')
  union all
  select 4, 'nothing Phase 10 adds is there yet: share_kind, share_links, share_link_live, shared_photos, share_link_header',
         not exists (select 1 from found),
         'found: ' || coalesce((select string_agg(name, ', ' order by name) from found), 'none')
  union all
  select 5, 'Postgres is 15 or later (the one-live-link rule needs NULLS NOT DISTINCT)',
         current_setting('server_version_num')::int >= 150000,
         current_setting('server_version')
  union all
  select 6, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' clear=' || (select count(*) from public.photos where deleted_at is null and moderation_status = 'clear')
  union all
  select 7, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
         || ' glance_photos=' || coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'glance_photos'), 'not there')
) checks
order by n;
