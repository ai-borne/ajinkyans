-- READ-ONLY pre-check for 20261224090000_remove_archive_link.sql. Run it BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude.
-- Keep the KEEP row: the post-check prints the same row, and it must match (a batch link may end or be made between
-- the two runs; then only live_batch and share_links may differ).
-- If row 1 says false, the removal has probably been applied already: run the post-check instead.
with
  fn as (
    select proname, md5(prosrc) as fingerprint from pg_proc where pronamespace = 'public'::regnamespace
  )
select * from (
  select 1 as n, 'the old link''s table and list function are still there' as "check",
         to_regclass('public.archive_glance') is not null and exists (select 1 from fn where proname = 'glance_photos') as ok,
         coalesce(to_regclass('public.archive_glance')::text, 'no archive_glance') as detail
  union all
  select 2, 'the whole-archive link has ended: nobody is cut off early',
         case when to_regclass('public.archive_glance') is null then false
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.archive_glance where expires_at > now()', false, true, '')))[1]::text::int = 0 end,
         case when to_regclass('public.archive_glance') is null then 'no archive_glance'
              else 'live: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.archive_glance where expires_at > now()', false, true, '')))[1]::text::int end
  union all
  select 3, 'no member, photograph or archive share link is still live',
         not exists (select 1 from public.share_links where kind <> 'batch' and revoked_at is null and expires_at > now()),
         'live: ' || (select count(*) from public.share_links where kind <> 'batch' and revoked_at is null and expires_at > now())
  union all
  select 4, 'the functions this replaces or drops are the ones the repository knows',
         (select count(*) from (values ('glance_photos', 'b538dfa7c7e2469b457481096ff0c758'), ('guard_account_deletion', '4641450bcf8a59d601d2fa0f79c62c34'), ('share_link_live', 'b1cc78c4af5f2912e155ba688c1038ab'), ('share_link_photos', '7625d8d071fd4f9ea38bd9667413000d')) as want(name, f) join fn on fn.proname = want.name and fn.fingerprint = want.f) = 4,
         coalesce((select string_agg(proname || ' ' || fingerprint, ', ' order by proname) from fn where proname in ('glance_photos', 'guard_account_deletion', 'share_link_live', 'share_link_photos')), 'none')
  union all
  select 5, 'nothing else reads the old table: no other function names it and no other table refers to it',
         not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%archive_glance%'
                     and proname not in ('glance_photos', 'guard_account_deletion'))
           and not exists (select 1 from pg_constraint where confrelid = to_regclass('public.archive_glance')),
         coalesce((select string_agg(proname, ', ' order by proname) from pg_proc
                   where pronamespace = 'public'::regnamespace and prosrc like '%archive_glance%'), 'none')
  union all
  select 6, 'KEEP: rows that must not change', null::boolean,
         'share_links=' || (select count(*) from public.share_links)
         || ' live_batch=' || (select count(*) from public.share_links where kind = 'batch' and revoked_at is null and expires_at > now())
         || ' photos=' || (select count(*) from public.photos)
         || ' profiles=' || (select count(*) from public.profiles)
) checks
order by n;
