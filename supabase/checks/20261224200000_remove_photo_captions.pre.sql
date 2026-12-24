-- READ-ONLY pre-check for 20261224200000_remove_photo_captions.sql. Run it BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added, liked or tagged between
-- the two runs changes them, so apply soon after this).
-- If rows 1 and 2 say false, it has probably been applied already: run the post-check instead.
with
  fn as (
    select proname as name, md5(prosrc) as fingerprint from pg_proc where pronamespace = 'public'::regnamespace
  ),
  words as (
    select p.id, o.caption, nullif(btrim(to_jsonb(p) ->> 'occasion_note'), '') as old_words
    from public.photos p left join public.posts o on o.id = p.post_id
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
  select 1 as n, 'the old caption column is still there' as "check",
         exists (select 1 from pg_attribute where attrelid = 'public.photos'::regclass and attname = 'occasion_note' and not attisdropped) as ok,
         'photos.occasion_note' as detail
  union all
  select 2, 'the functions this replaces or drops are the ones the repository knows',
         (select count(*) from (values ('photo_joins_post', '5164fa23d3fa84d80da3fbeb756a6fa8'), ('shared_photos', 'e2441f43755cf9d16f74142a1a253664')) as want(name, f)
          join fn on fn.name = want.name and fn.fingerprint = want.f) = 2,
         coalesce((select string_agg(name || ' ' || fingerprint, ', ' order by name) from fn where name in ('photo_joins_post', 'shared_photos')), 'none')
  union all
  select 3, 'no words are only on a photograph: each one''s old caption is its post''s',
         not exists (select 1 from words where old_words is not null and old_words is distinct from caption),
         'photographs with old words=' || (select count(*) from words where old_words is not null)
           || ' only there=' || (select count(*) from words where old_words is not null and old_words is distinct from caption)
  union all
  select 4, 'nothing else reads the column or calls the old list: no other function, view, rule or index',
         not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ '(\m(p|new|old)\.occasion_note|\mshared_photos\s*\()'
                     and proname not in ('photo_joins_post', 'shared_photos'))
           and not exists (select 1 from pg_views where schemaname = 'public' and definition ~ 'occasion_note')
           and not exists (select 1 from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~ 'occasion_note')
           and not exists (select 1 from pg_indexes where schemaname = 'public' and indexdef ~ 'occasion_note'),
         'functions, views, row rules and indexes'
  union all
  select 5, 'family links already have their new list, for the server only',
         exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.shared_posts(text,timestamptz,uuid,integer,uuid)')
                 and has_function_privilege('service_role', p.oid, 'execute')
                 and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')),
         'shared_posts'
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
