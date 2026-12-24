-- READ-ONLY post-check for 20261224120000_posts.sql. Run it AFTER applying. It only reads, and calls no function of the app.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's (a photograph added, liked or
-- tagged between the two runs changes them). If the query itself fails on "posts", the migration has not been applied.
-- Privileges are read as Postgres writes them: X = may call; an empty list means nobody but the owner.
with
  fn as (
    select p.proname as name, p.prosecdef, p.provolatile, p.proconfig, md5(p.prosrc) as fingerprint,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('feed_photos', 'held_photos', 'feed_posts', 'shared_posts', 'join_post', 'remove_post', 'photo_joins_post', 'photo_leaves_post')
  ),
  groups as (
    select p.post_id, count(*) as photographs, string_agg(p.id::text, ',' order by p.position) as members
    from public.photos p
    group by p.post_id
  ),
  other_functions as (
    select md5(coalesce(string_agg(p.oid::regprocedure::text || ':' || md5(p.prosrc) || ':' || coalesce(p.proacl::text, '-'),
             ';' order by p.oid::regprocedure::text collate "C"), '')) as print
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname not in ('feed_photos', 'held_photos', 'feed_posts', 'shared_posts', 'join_post', 'remove_post', 'photo_joins_post', 'photo_leaves_post')
  ),
  other_rights as (
    select md5(coalesce(string_agg(
             c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
               || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                            from pg_attribute a
                            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null
                              and not (c.relname = 'photos' and a.attname in ('post_id', 'position'))), ''),
             ';' order by c.relname collate "C"), '')) as print
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'posts'
  ),
  versions as (
    select md5(coalesce(string_agg(p.id::text || p.updated_at::text || coalesce(p.occasion_note, ''), ';' order by p.id), '')) as print from public.photos p
  )
select * from (
  select 1 as n, 'every photograph is in exactly one post of its own uploader, and no post is empty or holds more than 20' as "check",
         not exists (select 1 from public.photos p left join public.posts o on o.id = p.post_id and o.uploader_id = p.uploader_id where o.id is null)
           and not exists (select 1 from public.posts o where not exists (select 1 from public.photos p where p.post_id = o.id))
           and not exists (select 1 from groups where photographs > 20) as ok,
         'photographs=' || (select count(*) from public.photos) || ' posts=' || (select count(*) from public.posts)
           || ' of several=' || (select count(*) from groups where photographs > 1) as detail
  union all
  select 2, 'each photograph agrees with its post, and a post is removed exactly when all of its photographs are',
         not exists (
           select 1 from public.photos p join public.posts o on o.id = p.post_id
           where (p.batch_year, p.house, p.occasion) is distinct from (o.batch_year, o.house, o.occasion)
              or (p.occasion_note is not null and nullif(btrim(p.occasion_note), '') is distinct from o.caption)
         )
           and not exists (
             select 1 from public.posts o
             where (o.deleted_at is null) is distinct from exists (select 1 from public.photos p where p.post_id = o.id and p.deleted_at is null)
           ),
         'removed posts=' || (select count(*) from public.posts where deleted_at is not null)
  union all
  select 3, 'row security is on and forced on posts, with one rule: reading',
         (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.posts'::regclass)
           and (select string_agg(polname || ' ' || polcmd::text, ', ') from pg_policy where polrelid = 'public.posts'::regclass) = 'posts_select r',
         coalesce((select string_agg(polname || ' ' || polcmd::text, ', ') from pg_policy where polrelid = 'public.posts'::regclass), 'none')
  union all
  select 4, 'members may only read eight columns of posts; visitors and the server hold nothing',
         coalesce((select string_agg(r.rolname || ' ' || pr.privilege_type, ', ')
                   from pg_class c cross join lateral aclexplode(c.relacl) pr join pg_roles r on r.oid = pr.grantee
                   where c.oid = 'public.posts'::regclass and r.oid <> c.relowner), '') = ''
           and (select string_agg(a.attname || ' ' || split_part(acl::text, '/', 1), ', ' order by a.attname)
                from pg_attribute a cross join lateral unnest(a.attacl) acl where a.attrelid = 'public.posts'::regclass and a.attnum > 0)
             = 'batch_year authenticated=r, caption authenticated=r, created_at authenticated=r, deleted_at authenticated=r, house authenticated=r, id authenticated=r, occasion authenticated=r, uploader_id authenticated=r',
         coalesce((select string_agg(a.attname || ' ' || split_part(acl::text, '/', 1), ', ' order by a.attname)
                   from pg_attribute a cross join lateral unnest(a.attacl) acl where a.attrelid = 'public.posts'::regclass and a.attnum > 0), 'none')
  union all
  select 5, 'the indexes the lists page by are there',
         (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('posts_feed_idx', 'posts_batch_feed_idx', 'posts_house_feed_idx',
            'posts_occasion_feed_idx', 'posts_uploader_feed_idx', 'photos_post_idx', 'photos_decade_post_idx')) = 7,
         'found: ' || (select count(*) from pg_indexes where schemaname = 'public' and (indexname like 'posts%feed_idx' or indexname like 'photos%post_idx'))
  union all
  select 6, 'both triggers are on, and so is the version trigger again',
         (select count(*) from pg_trigger where tgrelid = 'public.photos'::regclass and tgenabled = 'O'
            and tgname in ('photos_join_post', 'photos_leave_post', 'photos_touch_updated_at')) = 3,
         coalesce((select string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname) from pg_trigger
                   where tgrelid = 'public.photos'::regclass and tgname in ('photos_join_post', 'photos_leave_post', 'photos_touch_updated_at')), 'none')
  union all
  select 7, 'feed_posts runs as the caller, for members only',
         (select count(*) from fn where name = 'feed_posts') = 1
           and exists (select 1 from fn where name = 'feed_posts' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X' and fingerprint = '4ea09cd82175a5d1271b063bcb900f05'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'feed_posts'), 'not there')
  union all
  select 8, 'shared_posts runs as the owner, for the server only',
         (select count(*) from fn where name = 'shared_posts') = 1
           and exists (select 1 from fn where name = 'shared_posts' and prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'service_role=X' and fingerprint = '4d2821bd7e08c158b1bfea6735a8ca24'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'shared_posts'), 'not there')
  union all
  select 9, 'join_post runs as the owner, for members only',
         (select count(*) from fn where name = 'join_post') = 1
           and exists (select 1 from fn where name = 'join_post' and prosecdef and provolatile = 'v'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X' and fingerprint = '9f560c0fe8bba2c3208cabd3cff23a14'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'join_post'), 'not there')
  union all
  select 10, 'remove_post runs as the owner, for members only',
         (select count(*) from fn where name = 'remove_post') = 1
           and exists (select 1 from fn where name = 'remove_post' and prosecdef and provolatile = 'v'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X' and fingerprint = '62d7a026b30e9d5665832711d4af145b'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'remove_post'), 'not there')
  union all
  select 11, 'photo_joins_post runs as the owner, and nobody may call it',
         (select count(*) from fn where name = 'photo_joins_post') = 1
           and exists (select 1 from fn where name = 'photo_joins_post' and prosecdef and provolatile = 'v'
                       and proconfig = array['search_path=""'] and callers = '' and fingerprint = '5164fa23d3fa84d80da3fbeb756a6fa8'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'photo_joins_post'), 'not there')
  union all
  select 12, 'photo_leaves_post runs as the owner, and nobody may call it',
         (select count(*) from fn where name = 'photo_leaves_post') = 1
           and exists (select 1 from fn where name = 'photo_leaves_post' and prosecdef and provolatile = 'v'
                       and proconfig = array['search_path=""'] and callers = '' and fingerprint = '05604d9d50ec5ab68b6daa97ce1e1a97'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'photo_leaves_post'), 'not there')
  union all
  select 13, 'feed_photos reads the caption from the post, as the caller, for members only',
         (select count(*) from fn where name = 'feed_photos') = 1
           and exists (select 1 from fn where name = 'feed_photos' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X' and fingerprint = '58c94c017560bc07028cfaf82db42db4'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'feed_photos'), 'not there')
  union all
  select 14, 'held_photos reads the caption from the post, as the caller, for members only',
         (select count(*) from fn where name = 'held_photos') = 1
           and exists (select 1 from fn where name = 'held_photos' and not prosecdef and provolatile = 's'
                       and proconfig = array['search_path=""'] and callers = 'authenticated=X' and fingerprint = '01dae2aa958e0a697fd9bf776deffd81'),
         coalesce((select fingerprint || ' | ' || callers from fn where name = 'held_photos'), 'not there')
  union all
  select 15, 'KEEP: rows', null::boolean,
         'photos=' || (select count(*) from public.photos)
           || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
           || ' held photos=' || (select count(*) from public.photos where moderation_status <> 'clear')
           || ' tags=' || (select count(*) from public.photo_tags)
           || ' likes=' || (select count(*) from public.photo_likes)
           || ' profiles=' || (select count(*) from public.profiles)
  union all
  select 16, 'KEEP: each photograph''s version and caption column', null::boolean, 'versions=' || (select print from versions)
  union all
  select 17, 'KEEP: every right on every other table and column', null::boolean, 'other rights=' || (select print from other_rights)
  union all
  select 18, 'KEEP: every other function in public, with its body and who may call it', null::boolean, 'other functions=' || (select print from other_functions)
  union all
  select 19, 'KEEP: the grouping, photograph by photograph', null::boolean,
         'posts=' || (select count(*) from groups) || ' grouping=' || coalesce((select md5(string_agg(members, ';' order by members)) from groups), '-')
) checks
order by n;
