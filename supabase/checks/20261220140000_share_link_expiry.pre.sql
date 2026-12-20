-- READ-ONLY pre-check for 20261220140000_share_link_expiry.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- The KEEP rows are for you to keep: the post-check prints the same rows, and they must match (the migration adds,
-- removes and revokes no photograph and no link).
-- If row 2 says false, the migration has probably been applied already: run the post-check instead.
with
  fn as (
    select p.oid, p.proname, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  added as (
    select 'share_links.expires_at' as name
    where exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'share_links' and column_name = 'expires_at')
    union all
    select 'archive_glance.expires_at'
    where exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'archive_glance' and column_name = 'expires_at')
    union all
    select proname from fn where proname in ('share_link_new', 'refuse_link_extension', 'share_link_photos', 'share_link_shows')
  ),
  -- The functions this migration rewrites, as Phase 10 and the search_path hardening left them.
  earlier as (
    select * from (values
      ('share_link_live(text)', '0672346a3fad1d016cf4cdf16308ad24'),
      ('shared_photos(text, timestamp with time zone, uuid, integer)', '1c758a00895a5ca5defe684455f70360'),
      ('glance_photos(text, date, timestamp with time zone, uuid, integer)', '1a7a1d612a88b23d2078c2b628f02913')
    ) as e(sig, fingerprint)
  )
select * from (
  select 1 as n, 'Phase 10 is applied: share_kind, share_links, and the three share link functions' as "check",
         to_regtype('public.share_kind') is not null and to_regclass('public.share_links') is not null
           and exists (select 1 from fn where sig = 'share_link_header(text)' and fingerprint = '438229cbe2a3450923519b2084c6560c')
           and exists (select 1 from fn where proname = 'share_link_live')
           and exists (select 1 from fn where proname = 'shared_photos') as ok,
         coalesce(to_regclass('public.share_links')::text, 'no share_links') || ', share_link_header '
           || coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'share_link_header'), 'not there') as detail
  union all
  select 2, 'nothing this migration adds is there yet, and the functions it rewrites are as Phase 10 and the hardening left them',
         not exists (select 1 from added)
           and (select count(*) from earlier e join fn f on f.sig = e.sig and f.fingerprint = e.fingerprint) = 3,
         'found: ' || coalesce((select string_agg(name, ', ' order by name) from added), 'none') || ' | rewritten already: '
           || coalesce((select string_agg(e.sig, ', ') from earlier e
                        where not exists (select 1 from fn f where f.sig = e.sig and f.fingerprint = e.fingerprint)), 'none')
  union all
  select 3, 'the whole-archive family link table holds one row at most',
         to_regclass('public.archive_glance') is not null
           and (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.archive_glance', false, true, '')))[1]::text::int <= 1,
         'archive_glance rows: ' || coalesce((xpath('/row/n/text()',
           query_to_xml('select count(*) as n from public.archive_glance', false, true, '')))[1]::text, 'not there')
  union all
  select 4, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' clear=' || (select count(*) from public.photos where deleted_at is null and moderation_status = 'clear')
  union all
  select 5, 'KEEP: share links', null::boolean,
         'share_links=' || (select count(*) from public.share_links)
         || ' revoked=' || (select count(*) from public.share_links where revoked_at is not null)
  union all
  select 6, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
) checks
order by n;
