-- READ-ONLY post-check for 20261220120000_share_links.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 6 say false, the migration has not been applied. The INFO row only counts; it never stops you.
-- Privileges are read as Postgres writes them: r = read, a = add, w = change, d = remove.
with
  fn as (
    select p.oid, p.proname, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig, p.prosecdef,
           array_to_string(p.proconfig, ',') as config, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  link_table as (
    select c.oid, c.relowner, c.relacl, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c where c.oid = to_regclass('public.share_links')
  ),
  -- Who other than the owner holds a right on the table, or on one of its columns, and which.
  rights as (
    select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from link_table t, unnest(coalesce(t.relacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(t.relowner)), '') || ' | '
           || coalesce((select string_agg(att.attname || ' ' || split_part(r::text, '/', 1), ' ' order by att.attname)
                        from link_table t join pg_attribute att on att.attrelid = t.oid, unnest(coalesce(att.attacl, '{}')) r
                        where att.attnum > 0 and not att.attisdropped), '') as list
  ),
  columns as (
    select array_agg(att.attname::text order by att.attnum) as list
    from link_table t join pg_attribute att on att.attrelid = t.oid
    where att.attnum > 0 and not att.attisdropped
  ),
  live_index as (
    select i.indisunique and i.indnullsnotdistinct and pg_get_expr(i.indpred, i.indrelid) = '(revoked_at IS NULL)'
             and array(select a.attname::text from unnest(i.indkey) with ordinality k(attnum, ord)
                       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum order by k.ord)
               = array['created_by', 'kind', 'photo_id', 'batch_year'] as ok
    from pg_index i where i.indexrelid = to_regclass('public.share_links_live_once_idx')
  ),
  links_to as (
    select string_agg(c.confrelid::regclass::text || ':' || c.confdeltype::text, ' ' order by c.confrelid::regclass::text) as list
    from link_table t join pg_constraint c on c.conrelid = t.oid and c.contype = 'f'
  ),
  checks_on as (
    select string_agg(c.conname::text, ' ' order by c.conname) as list
    from link_table t join pg_constraint c on c.conrelid = t.oid and c.contype in ('c', 'u')
  ),
  written as (
    select * from (values
      ('share_link_header(text)', '438229cbe2a3450923519b2084c6560c', true),
      ('share_link_live(text)', '0672346a3fad1d016cf4cdf16308ad24', false),
      ('shared_photos(text, timestamp with time zone, uuid, integer)', '1c758a00895a5ca5defe684455f70360', true)
    ) as w(sig, fingerprint, definer)
  ),
  callers as (
    select w.sig, w.definer, role, coalesce(has_function_privilege(role, f.oid, 'execute'), false) as may
    from written w join fn f on f.sig = w.sig, unnest(array['service_role', 'authenticated', 'anon']) as role
  )
select * from (
  select 1 as n, 'share_kind has the four kinds in order: photo, batch, member, archive' as "check",
         coalesce((select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e
                   where e.enumtypid = to_regtype('public.share_kind')), '{}') = array['photo', 'batch', 'member', 'archive'] as ok,
         coalesce((select string_agg(e.enumlabel::text, ', ' order by e.enumsortorder) from pg_enum e
                   where e.enumtypid = to_regtype('public.share_kind')), 'not there') as detail
  union all
  select 2, 'share_links has exactly its eight columns (no expiry), row security on and forced, and no rules',
         coalesce((select list from columns), '{}')
             = array['id', 'token_hash', 'created_by', 'kind', 'photo_id', 'batch_year', 'created_at', 'revoked_at']
           and coalesce((select relrowsecurity and relforcerowsecurity from link_table), false)
           and not exists (select 1 from pg_policy where polrelid = to_regclass('public.share_links')),
         coalesce((select array_to_string(list, ',') from columns), 'not there') || ' | rules='
           || (select count(*) from pg_policy where polrelid = to_regclass('public.share_links'))
  union all
  select 3, 'only the service role holds a right: read and add links, and change revoked_at only; signed-in members and visitors hold none',
         coalesce((select list from rights), '') = 'service_role=ar | revoked_at service_role=w',
         coalesce((select list from rights), 'not there')
  union all
  select 4, 'the three functions are the ones the migration wrote, once each, with an empty search_path; the private rule runs as the caller',
         (select count(*) from written w join fn f on f.sig = w.sig
           where f.fingerprint = w.fingerprint and f.prosecdef = w.definer and f.config = 'search_path=""') = 3
           and (select count(*) from fn where proname in ('share_link_header', 'share_link_live', 'shared_photos')) = 3,
         coalesce((select string_agg(sig || ' ' || fingerprint || ' definer=' || prosecdef, ', ' order by sig) from fn
                   where proname in ('share_link_header', 'share_link_live', 'shared_photos')), 'none there')
  union all
  select 5, 'only the service role may call shared_photos and share_link_header; nobody may call share_link_live',
         (select count(*) from callers) = 9
           and not exists (select 1 from callers where may <> (definer and role = 'service_role')),
         coalesce((select string_agg(sig || ' ' || role || '=' || may, ', ' order by sig, role) from callers), 'none')
  union all
  select 6, 'one live link per member and target; each hash once and well formed; each kind its own target; a link goes with its sharer and its photograph',
         coalesce((select ok from live_index), false)
           and coalesce((select list from checks_on), '')
             = 'share_links_batch_year share_links_target share_links_token_hash share_links_token_hash_key'
           and coalesce((select list from links_to), '') = 'photos:c profiles:c',
         coalesce((select list from checks_on), 'no checks') || ' | ' || coalesce((select list from links_to), 'no references')
           || ' | live index ' || coalesce((select ok::text from live_index), 'not there')
  union all
  select 7, 'Phases 8 and 8b and the whole-archive family link are untouched',
         exists (select 1 from fn where proname = 'can_read_photo' and fingerprint = 'a34ad028677fe7df53df8ae0bbe17102')
           and exists (select 1 from fn where sig = 'tag_email_candidates(uuid, uuid)' and fingerprint = 'e2e64164f82876dde54ddf3d8405ff2e')
           and to_regclass('public.archive_glance') is not null and to_regclass('public.glance_guesses') is not null,
         coalesce((select string_agg(proname || '=' || fingerprint, ', ' order by proname) from fn
                   where proname in ('can_read_photo', 'tag_email_candidates')), 'not there')
  union all
  select 8, 'INFO: share links, live and revoked', null::boolean,
         case when to_regclass('public.share_links') is null then 'share_links not there'
              else 'live=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is null', false, true, '')))[1]::text
                   || ' revoked=' || (xpath('/row/n/text()', query_to_xml(
                     'select count(*) as n from public.share_links where revoked_at is not null', false, true, '')))[1]::text
         end
  union all
  select 9, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
         || ' clear=' || (select count(*) from public.photos where deleted_at is null and moderation_status = 'clear')
  union all
  select 10, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
         || ' glance_photos=' || coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'glance_photos'), 'not there')
) checks
order by n;
