-- READ-ONLY post-check for 20261219140000_feed_newest_first.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP row must equal the pre-check's.
-- If rows 1 to 4 say false, the migration has not been applied.
with
  fn as (
    select p.oid, p.proname, p.prosecdef, p.proconfig, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  feed as (
    select to_regprocedure(
      'public.feed_photos(integer,integer,public.photo_house,public.occasion,text,timestamptz,uuid,integer)'
    ) as oid
  ),
  callers as (
    select role, coalesce(has_function_privilege(role, (select oid from feed), 'execute'), false) as may
    from unnest(array['authenticated', 'anon', 'service_role']) as role
  ),
  everyone as (
    select exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = (select oid from feed) and a.grantee = 0
    ) as may
  )
select * from (
  select 1 as n, 'feed_photos exists once, with the body the migration wrote' as "check",
         (select count(*) from fn where proname = 'feed_photos') = 1
           and exists (select 1 from fn where oid = (select oid from feed) and fingerprint = '5645f730a2a614acee3cec89286a484b')
           as ok,
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'feed_photos'), 'not there') as detail
  union all
  select 2, 'feed_photos runs as the caller (security invoker) with an empty search_path',
         coalesce((select not prosecdef and proconfig = array['search_path=""'] from fn where oid = (select oid from feed)), false),
         coalesce((select array_to_string(proconfig, ',') from fn where oid = (select oid from feed)), 'not there')
  union all
  select 3, 'only authenticated may call feed_photos: not anon, not service_role, not everyone',
         (select oid from feed) is not null
           and (select may from callers where role = 'authenticated')
           and not (select may from callers where role = 'anon')
           and not (select may from callers where role = 'service_role')
           and not (select may from everyone),
         (select string_agg(role || '=' || may, ' ' order by role) from callers) || ' everyone=' || (select may from everyone)
  union all
  select 4, 'photos_feed_order_idx is on (created_at desc, id desc) over photographs not removed',
         coalesce(pg_get_indexdef(to_regclass('public.photos_feed_order_idx'))
           like '%(created_at DESC, id DESC) WHERE (deleted_at IS NULL)', false),
         coalesce(pg_get_indexdef(to_regclass('public.photos_feed_order_idx')), 'not there')
  union all
  select 5, 'search_photos is still there (Phase 8 drops it)',
         (select count(*) from fn where proname = 'search_photos') = 1,
         'found: ' || (select count(*) from fn where proname = 'search_photos')
  union all
  select 6, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
) checks
order by n;
