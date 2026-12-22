-- READ-ONLY post-check for 20261224090000_remove_archive_link.sql. Run it AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude.
-- The KEEP row must match the pre-check's.
with
  fn as (
    select proname, md5(prosrc) as fingerprint from pg_proc where pronamespace = 'public'::regnamespace
  )
select * from (
  select 1 as n, 'archive_glance and glance_photos are gone' as "check",
         to_regclass('public.archive_glance') is null and not exists (select 1 from fn where proname = 'glance_photos') as ok,
         coalesce(to_regclass('public.archive_glance')::text, 'gone') as detail
  union all
  select 2, 'no function names the old table',
         not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%archive_glance%'),
         coalesce((select string_agg(proname, ', ' order by proname) from pg_proc
                   where pronamespace = 'public'::regnamespace and prosrc like '%archive_glance%'), 'none')
  union all
  select 3, 'the three functions are as this migration writes them',
         (select count(*) from (values ('guard_account_deletion', 'aa19f9dab4d0ef13131727305665597b'), ('share_link_live', 'c213be547ed00314985a8787b235ebc2'), ('share_link_photos', '3508771ee1bd4e4978846e241c8e369d')) as want(name, f) join fn on fn.proname = want.name and fn.fingerprint = want.f) = 3,
         coalesce((select string_agg(proname || ' ' || fingerprint, ', ' order by proname) from fn where proname in ('glance_photos', 'guard_account_deletion', 'share_link_live', 'share_link_photos')), 'none')
  union all
  select 4, 'visitors and members may still call none of the family link functions',
         not exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) as role
                     where p.pronamespace = 'public'::regnamespace
                       and p.proname in ('guard_account_deletion', 'share_link_live', 'share_link_photos', 'shared_photos', 'share_link_header', 'share_link_shows')
                       and has_function_privilege(role, p.oid, 'execute')),
         'anon and authenticated'
  union all
  select 5, 'account deletion is still guarded',
         exists (select 1 from pg_trigger where tgname = 'profiles_account_deletion' and tgrelid = 'public.profiles'::regclass),
         'profiles_account_deletion'
  union all
  select 6, 'KEEP: rows that must not change', null::boolean,
         'share_links=' || (select count(*) from public.share_links)
         || ' live_batch=' || (select count(*) from public.share_links where kind = 'batch' and revoked_at is null and expires_at > now())
         || ' photos=' || (select count(*) from public.photos)
         || ' profiles=' || (select count(*) from public.profiles)
) checks
order by n;
