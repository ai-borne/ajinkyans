-- READ-ONLY pre-check for 20261222120000_one_call_per_screen.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match.
-- If rows 1 to 4 say false, the migration has probably been applied already: run the post-check instead.
with
  old_feed as (
    select to_regprocedure('public.feed_photos(integer,integer,public.photo_house,public.occasion,text,timestamptz,uuid,integer)') as oid
  ),
  rights_print as (
    select md5(coalesce(string_agg(
             c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
               || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                            from pg_attribute a
                            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), ''),
             ';' order by c.relname collate "C"), '')) as print
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
  ),
  other_functions as (
    select md5(coalesce(string_agg(p.oid::regprocedure::text || ':' || md5(p.prosrc) || ':' || coalesce(p.proacl::text, '-'),
             ';' order by p.oid::regprocedure::text collate "C"), '')) as print
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname not in ('feed_photos', 'held_photos', 'viewer_context', 'notices_page', 'blocked_members')
  )
select * from (
  select 1 as n, 'feed_photos is still the eight-argument one, with no like_count' as "check",
         (select oid from old_feed) is not null
           and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'feed_photos'
                           and pg_get_function_result(p.oid) like '%like_count%') as ok,
         coalesce((select string_agg(p.oid::regprocedure::text, ' | ') from pg_proc p
                   where p.pronamespace = 'public'::regnamespace and p.proname = 'feed_photos'), 'not there') as detail
  union all
  select 2, 'held_photos is still the one without updated_at and sizes',
         exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.held_photos()')
                 and pg_get_function_result(p.oid) not like '%updated_at%'),
         coalesce(pg_get_function_result(to_regprocedure('public.held_photos()')), 'not there')
  union all
  select 3, 'viewer_context, notices_page and blocked_members are not there yet',
         to_regprocedure('public.viewer_context(text[])') is null
           and to_regprocedure('public.notices_page(text[],integer)') is null
           and to_regprocedure('public.blocked_members(timestamptz,uuid,integer)') is null,
         'found: ' || (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
                       and p.proname in ('viewer_context', 'notices_page', 'blocked_members'))
  union all
  select 4, 'photos_uploader_feed_idx and notifications_unread_idx are not there yet',
         to_regclass('public.photos_uploader_feed_idx') is null and to_regclass('public.notifications_unread_idx') is null,
         'found: ' || (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace
                       and c.relname in ('photos_uploader_feed_idx', 'notifications_unread_idx'))
  union all
  select 5, 'what the new functions build on is there: photo_like_summary, can_read_photo, vouching_enabled, member_blocks',
         to_regprocedure('public.photo_like_summary(uuid[])') is not null
           and to_regprocedure('public.can_read_photo(uuid,public.moderation_status,timestamptz)') is not null
           and to_regprocedure('public.vouching_enabled()') is not null
           and to_regclass('public.member_blocks') is not null,
         'photo_like_summary=' || (to_regprocedure('public.photo_like_summary(uuid[])') is not null)
           || ' can_read_photo=' || (to_regprocedure('public.can_read_photo(uuid,public.moderation_status,timestamptz)') is not null)
           || ' member_blocks=' || (to_regclass('public.member_blocks') is not null)
  union all
  select 6, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
           || ' photos=' || (select count(*) from public.photos)
           || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
           || ' notifications=' || (select count(*) from public.notifications)
           || ' member_blocks=' || (select count(*) from public.member_blocks)
  union all
  select 7, 'KEEP: every right on every table, view and sequence in public', null::boolean,
         'table rights=' || (select print from rights_print)
  union all
  select 8, 'KEEP: every other function in public, with its body and who may call it', null::boolean,
         'other functions=' || (select print from other_functions)
) checks
order by n;
