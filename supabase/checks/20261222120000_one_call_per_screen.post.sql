-- READ-ONLY post-check for 20261222120000_one_call_per_screen.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied. Nothing here calls a function.
-- Privileges are read as Postgres writes them: X = may call; an empty list means nobody but the owner.
with
  fn as (
    select p.proname as name, p.oid, p.prosecdef, p.provolatile, p.proconfig, md5(p.prosrc) as fingerprint,
           pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('feed_photos', 'held_photos', 'viewer_context', 'notices_page', 'blocked_members')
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
  select 1 as n, 'feed_photos exists once, ten arguments, runs as the caller with an empty search_path, only members may call it, and its body is the migration''s' as "check",
         (select count(*) from fn where name = 'feed_photos') = 1
           and exists (select 1 from fn where name = 'feed_photos' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X'
                       and args like '%p_uploader uuid%' and args like '%p_photo_id uuid%'
                       and result like '%like_count integer, liked_by_me boolean)'
                       and fingerprint = 'da95daa33b9209883c1d126bf0ec3593') as ok,
         coalesce((select string_agg(fingerprint || ' | ' || callers, '; ') from fn where name = 'feed_photos'), 'not there') as detail
  union all
  select 2, 'held_photos has updated_at, width and height, runs as the caller with an empty search_path, only members may call it, and its body is the migration''s',
         (select count(*) from fn where name = 'held_photos') = 1
           and exists (select 1 from fn where name = 'held_photos' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X'
                       and result like '%updated_at timestamp with time zone, width integer, height integer)'
                       and fingerprint = 'c8d0cc6d732f6eb9974bb7d3aae422c9'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'held_photos'), 'not there')
  union all
  select 3, 'viewer_context runs as the caller with an empty search_path, only members may call it, and its body is the migration''s',
         (select count(*) from fn where name = 'viewer_context') = 1
           and exists (select 1 from fn where name = 'viewer_context' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X'
                       and result = 'TABLE(profile jsonb, vouching boolean, unread integer)'
                       and fingerprint = '4577aa8ca0f8750b1da82e2c7d1ee48b'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'viewer_context'), 'not there')
  union all
  select 4, 'notices_page runs as the caller with an empty search_path, only members may call it, and its body is the migration''s',
         (select count(*) from fn where name = 'notices_page') = 1
           and exists (select 1 from fn where name = 'notices_page' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X'
                       and result like '%actor_username text, photo_openable boolean)'
                       and fingerprint = '593032eabbea095c5e6e5b20e298b4b4'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'notices_page'), 'not there')
  union all
  select 5, 'blocked_members runs as the caller with an empty search_path, only members may call it, and its body is the migration''s',
         (select count(*) from fn where name = 'blocked_members') = 1
           and exists (select 1 from fn where name = 'blocked_members' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X'
                       and result = 'TABLE(member_id uuid, blocked_at timestamp with time zone, username text)'
                       and fingerprint = 'e2955cdad23e66fa69abdb589ab585ef'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'blocked_members'), 'not there')
  union all
  select 6, 'photos_uploader_feed_idx is on (uploader_id, created_at desc, id desc) over photographs not removed',
         coalesce(pg_get_indexdef(to_regclass('public.photos_uploader_feed_idx'))
           like '%(uploader_id, created_at DESC, id DESC) WHERE (deleted_at IS NULL)', false),
         coalesce(pg_get_indexdef(to_regclass('public.photos_uploader_feed_idx')), 'not there')
  union all
  select 7, 'notifications_unread_idx is on (user_id, kind) over unread notices',
         coalesce(pg_get_indexdef(to_regclass('public.notifications_unread_idx'))
           like '%(user_id, kind) WHERE (read_at IS NULL)', false),
         coalesce(pg_get_indexdef(to_regclass('public.notifications_unread_idx')), 'not there')
  union all
  select 8, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
           || ' photos=' || (select count(*) from public.photos)
           || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
           || ' notifications=' || (select count(*) from public.notifications)
           || ' member_blocks=' || (select count(*) from public.member_blocks)
  union all
  select 9, 'KEEP: every right on every table, view and sequence in public', null::boolean,
         'table rights=' || (select print from rights_print)
  union all
  select 10, 'KEEP: every other function in public, with its body and who may call it', null::boolean,
         'other functions=' || (select print from other_functions)
) checks
order by n;
