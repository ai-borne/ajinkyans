-- READ-ONLY post-check for 20261224200000_remove_photo_captions.sql. Run it AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude.
-- The KEEP rows must equal the pre-check's (a photograph added, liked or tagged between the two runs changes them).
with
  fn as (
    select p.oid, p.proname as name, md5(p.prosrc) as fingerprint, p.prosecdef, p.proconfig,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  ),
  other_functions as (
    select md5(coalesce(string_agg(p.oid::regprocedure::text || ':' || md5(p.prosrc) || ':' || coalesce(p.proacl::text, '-'),
             ';' order by p.oid::regprocedure::text collate "C"), '')) as print
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname not in ('photo_joins_post', 'shared_photos')
  ),
  other_rights as (
    select md5(coalesce(string_agg(
             c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
               || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                            from pg_attribute a
                            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null
                              and not (c.relname = 'photos' and a.attname = 'occasion_note')), ''),
             ';' order by c.relname collate "C"), '')) as print
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
  )
select * from (
  select 1 as n, 'the old caption column is gone, and its length rule with it' as "check",
         not exists (select 1 from pg_attribute where attrelid = 'public.photos'::regclass and attname = 'occasion_note' and not attisdropped)
           and not exists (select 1 from pg_constraint where conrelid = 'public.photos'::regclass and conname = 'photos_occasion_note') as ok,
         'photos.occasion_note' as detail
  union all
  select 2, 'the family link''s old list is gone',
         not exists (select 1 from fn where name = 'shared_photos'),
         coalesce((select string_agg(oid::regprocedure::text, ', ') from fn where name = 'shared_photos'), 'gone')
  union all
  select 3, 'photo_joins_post is as this migration writes it, runs as the owner, and nobody may call it',
         exists (select 1 from fn where name = 'photo_joins_post' and prosecdef and proconfig = array['search_path=""']
                 and callers = '' and fingerprint = 'c8dca74e1c6b651e161fc3676e262785'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'photo_joins_post'), 'not there')
  union all
  select 4, 'the photographs'' post and version triggers are on',
         (select count(*) from pg_trigger where tgrelid = 'public.photos'::regclass and tgenabled = 'O'
            and tgname in ('photos_join_post', 'photos_leave_post', 'photos_touch_updated_at')) = 3,
         coalesce((select string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname) from pg_trigger
                   where tgrelid = 'public.photos'::regclass and tgname in ('photos_join_post', 'photos_leave_post', 'photos_touch_updated_at')), 'none')
  union all
  select 5, 'family links still have their list, for the server only',
         exists (select 1 from fn where name = 'shared_posts' and prosecdef and callers = 'service_role=X'),
         coalesce((select callers from fn where name = 'shared_posts'), 'not there')
  union all
  select 6, 'KEEP: rows', null::boolean,
         'photos=' || (select count(*) from public.photos) || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
         || ' posts=' || (select count(*) from public.posts) || ' tags=' || (select count(*) from public.photo_tags)
         || ' likes=' || (select count(*) from public.photo_likes) || ' share_links=' || (select count(*) from public.share_links)
         || ' profiles=' || (select count(*) from public.profiles)
  union all
  select 7, 'KEEP: every photograph''s version, post and place', null,
         (select md5(coalesce(string_agg(p.id::text || p.updated_at::text || p.post_id::text || p.position::text, ';' order by p.id), '')) from public.photos p)
  union all
  select 8, 'KEEP: every post''s caption', null,
         'with words=' || (select count(*) from public.posts where caption is not null) || ' '
         || (select md5(coalesce(string_agg(o.id::text || coalesce(o.caption, ''), ';' order by o.id), '')) from public.posts o)
  union all
  select 9, 'KEEP: every right on every other table and column', null, (select print from other_rights)
  union all
  select 10, 'KEEP: every other function in public, with its body and who may call it', null, (select print from other_functions)
) checks
order by n;
