-- READ-ONLY post-check for 20261220140000_share_link_expiry.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 7 say false, the migration has not been applied. The INFO row only counts; it never stops you.
-- Privileges are read as Postgres writes them: r = read, a = add, w = change.
with
  fn as (
    select p.oid, p.proname, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig, p.prosecdef,
           array_to_string(p.proconfig, ',') as config, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  ends as (
    select c.table_name, c.is_nullable, c.column_default
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name in ('share_links', 'archive_glance') and c.column_name = 'expires_at'
  ),
  written as (
    select * from (values
      ('glance_photos(text, date, timestamp with time zone, uuid, integer)', 'b538dfa7c7e2469b457481096ff0c758', true, true),
      ('refuse_link_extension()', '6ee74b79b300e01551db17f302d12dc3', false, false),
      ('share_link_header(text)', '438229cbe2a3450923519b2084c6560c', true, true),
      ('share_link_live(text)', 'b1cc78c4af5f2912e155ba688c1038ab', false, false),
      ('share_link_new()', 'e23009a1d2dca964a8d7e23b44934da6', false, false),
      ('share_link_photos(text)', '7625d8d071fd4f9ea38bd9667413000d', false, false),
      ('share_link_shows(text, uuid)', 'a432d5a72faa416778e6faa31761add5', true, true),
      ('shared_photos(text, timestamp with time zone, uuid, integer)', 'e2441f43755cf9d16f74142a1a253664', true, true)
    ) as w(sig, fingerprint, definer, server_calls)
  ),
  callers as (
    select w.sig, w.server_calls, role, coalesce(has_function_privilege(role, f.oid, 'execute'), false) as may
    from written w join fn f on f.sig = w.sig, unnest(array['service_role', 'authenticated', 'anon']) as role
  ),
  triggers as (
    select string_agg(c.relname || ':' || t.tgname || ':' || p.proname, ' ' order by t.tgname) as list
    from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_class c on c.oid = t.tgrelid
    where not t.tgisinternal and t.tgrelid in (to_regclass('public.share_links'), to_regclass('public.archive_glance'))
  ),
  -- Who other than the owner holds a right on a table, or on one of its columns, and which.
  rights as (
    select c.relname,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text) from unnest(coalesce(c.relacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '') || ' | '
           || coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname)
                        from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '') as list
    from pg_class c where c.oid in (to_regclass('public.share_links'), to_regclass('public.archive_glance'))
  )
select * from (
  select 1 as n, 'share_links.expires_at is there, never empty, and 72 hours from now by default' as "check",
         exists (select 1 from ends where table_name = 'share_links' and is_nullable = 'NO'
                   and column_default = '(now() + ''72:00:00''::interval)') as ok,
         coalesce((select is_nullable || ' ' || coalesce(column_default, 'no default') from ends where table_name = 'share_links'), 'not there')
           as detail
  union all
  select 2, 'archive_glance.expires_at is there and never empty',
         exists (select 1 from ends where table_name = 'archive_glance' and is_nullable = 'NO'),
         coalesce((select is_nullable || ' ' || coalesce(column_default, 'no default') from ends where table_name = 'archive_glance'), 'not there')
  union all
  select 3, 'the eight functions are the ones the migration wrote (or left), once each, with an empty search_path',
         (select count(*) from written w join fn f on f.sig = w.sig
           where f.fingerprint = w.fingerprint and f.prosecdef = w.definer and f.config = 'search_path=""') = 8,
         coalesce((select string_agg(f.sig || ' ' || f.fingerprint, ', ' order by f.sig) from written w join fn f on f.sig = w.sig
                   where f.fingerprint <> w.fingerprint or f.config is distinct from 'search_path=""'), 'all as written')
  union all
  select 4, 'only the service role may call shared_photos, share_link_header, share_link_shows and glance_photos; nobody may call the rest',
         (select count(*) from callers) = 24
           and not exists (select 1 from callers where may <> (server_calls and role = 'service_role')),
         coalesce((select string_agg(sig || ' ' || role, ', ' order by sig, role) from callers
                   where may <> (server_calls and role = 'service_role')), 'as written')
  union all
  select 5, 'a new link may only be for a batch and gets its own times; neither kind of link may be extended',
         coalesce((select list from triggers), '') = 'archive_glance:archive_glance_no_extension:refuse_link_extension '
           || 'share_links:share_links_new:share_link_new share_links:share_links_no_extension:refuse_link_extension',
         coalesce((select list from triggers), 'no triggers')
  union all
  select 6, 'the service role may read and add share links and change revoked_at only, and may only read the whole-archive link',
         coalesce((select list from rights where relname = 'share_links'), '') = 'service_role=ar | revoked_at service_role=w'
           and coalesce((select list from rights where relname = 'archive_glance'), '') = 'service_role=r | ',
         coalesce((select string_agg(relname || ': ' || list, '; ' order by relname) from rights), 'not there')
  union all
  select 7, 'sharing a batch again makes a fresh link: the one-live-link index is gone, live links are found by member',
         to_regclass('public.share_links_live_once_idx') is null and to_regclass('public.share_links_live_by_member_idx') is not null,
         coalesce(to_regclass('public.share_links_live_once_idx')::text, 'no one-live-link index') || ', '
           || coalesce(to_regclass('public.share_links_live_by_member_idx')::text, 'no live-by-member index')
  union all
  select 8, 'INFO: share links, live, expired and revoked, and live ones that are not for a batch', null::boolean,
         case when not exists (select 1 from ends where table_name = 'share_links') then 'expires_at not there'
              else 'live=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is null and expires_at > now()', false, true, '')))[1]::text
                   || ' expired=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is null and expires_at <= now()', false, true, '')))[1]::text
                   || ' revoked=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is not null', false, true, '')))[1]::text
                   || ' live_not_batch=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is null and expires_at > now() and kind <> ''batch''',
                     false, true, '')))[1]::text
         end
  union all
  select 9, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' clear=' || (select count(*) from public.photos where deleted_at is null and moderation_status = 'clear')
  union all
  select 10, 'KEEP: share links', null::boolean,
         'share_links=' || (select count(*) from public.share_links)
         || ' revoked=' || (select count(*) from public.share_links where revoked_at is not null)
  union all
  select 11, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
) checks
order by n;
