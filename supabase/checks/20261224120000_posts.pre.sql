-- READ-ONLY pre-check for 20261224120000_posts.sql. Run it BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added, liked or tagged between
-- the two runs changes them, so apply soon after this).
-- The POST rows at the end are the grouping: one row for each post the migration will make from the photographs already
-- there, found by the migration's own query (posts-checks.integration.test.ts holds the two together).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with recursive
  listed as (
    select p.id, p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), '') as caption, p.created_at,
           p.deleted_at, p.deleted_by,
           dense_rank() over (order by p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), ''), p.deleted_at is null) as pile,
           row_number() over (partition by p.uploader_id, p.batch_year, p.house, p.occasion, nullif(btrim(p.occasion_note), ''), p.deleted_at is null
                              order by p.created_at, p.id) as turn
    from public.photos p
  ),
  walked as (
    select l.id, l.pile, l.turn, l.id as first_id, l.created_at as started, 0 as place from listed l where l.turn = 1
    union all
    select l.id, l.pile, l.turn,
           case when joins.yes then w.first_id else l.id end,
           case when joins.yes then w.started else l.created_at end,
           case when joins.yes then w.place + 1 else 0 end
    from walked w
    join listed l on l.pile = w.pile and l.turn = w.turn + 1
    cross join lateral (select l.created_at <= w.started + interval '10 minutes' and w.place + 1 < 20 as yes) joins
  ),
  groups as (
    select w.first_id, count(*) as photographs, string_agg(w.id::text, ',' order by w.place) as members,
           min(l.created_at) as first_added, max(l.created_at) as last_added
    from walked w join listed l on l.id = w.id
    group by w.first_id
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
  select 1 as n, 'posts, its two columns on photos and its functions are not there yet' as "check",
         to_regclass('public.posts') is null
           and not exists (select 1 from pg_attribute where attrelid = 'public.photos'::regclass and attname in ('post_id', 'position') and not attisdropped)
           and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                           and p.proname in ('feed_posts', 'shared_posts', 'join_post', 'remove_post', 'photo_joins_post', 'photo_leaves_post')) as ok,
         coalesce(to_regclass('public.posts')::text, 'no posts table') as detail
  union all
  select 2, 'the two functions this replaces are the ones the repository knows',
         (select count(*) from (values ('feed_photos', 'da95daa33b9209883c1d126bf0ec3593'), ('held_photos', 'c8d0cc6d732f6eb9974bb7d3aae422c9')) as want(name, f)
          join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = want.name and md5(p.prosrc) = want.f) = 2,
         coalesce((select string_agg(p.proname || ' ' || md5(p.prosrc), ', ' order by p.proname) from pg_proc p
                   where p.pronamespace = 'public'::regnamespace and p.proname in ('feed_photos', 'held_photos')), 'none')
  union all
  select 3, 'what the new functions build on is there',
         to_regprocedure('public.photo_like_summary(uuid[])') is not null
           and to_regprocedure('public.can_read_photo(uuid,public.moderation_status,timestamptz)') is not null
           and to_regprocedure('public.share_link_live(text)') is not null
           and exists (select 1 from pg_trigger where tgrelid = 'public.photos'::regclass and tgname = 'photos_touch_updated_at' and tgenabled = 'O'),
         'likes, reading rule, live link and version trigger'
  union all
  select 4, 'every photograph falls in exactly one post, and no post holds more than 20',
         (select count(*) from walked) = (select count(*) from public.photos)
           and (select count(distinct id) from walked) = (select count(*) from public.photos)
           and not exists (select 1 from groups where photographs > 20),
         'photographs=' || (select count(*) from walked) || ' posts=' || (select count(*) from groups)
           || ' of several=' || (select count(*) from groups where photographs > 1)
           || ' largest=' || coalesce((select max(photographs) from groups), 0)
  union all
  select 5, 'KEEP: rows', null::boolean,
         'photos=' || (select count(*) from public.photos)
           || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
           || ' held photos=' || (select count(*) from public.photos where moderation_status <> 'clear')
           || ' tags=' || (select count(*) from public.photo_tags)
           || ' likes=' || (select count(*) from public.photo_likes)
           || ' profiles=' || (select count(*) from public.profiles)
  union all
  select 6, 'KEEP: each photograph''s version and caption column', null::boolean, 'versions=' || (select print from versions)
  union all
  select 7, 'KEEP: every right on every other table and column', null::boolean, 'other rights=' || (select print from other_rights)
  union all
  select 8, 'KEEP: every other function in public, with its body and who may call it', null::boolean, 'other functions=' || (select print from other_functions)
  union all
  select 9, 'KEEP: the grouping, photograph by photograph', null::boolean,
         'posts=' || (select count(*) from groups) || ' grouping=' || coalesce((select md5(string_agg(members, ';' order by members)) from groups), '-')
  union all
  select 100 + row_number() over (order by g.first_added, g.first_id), 'POST: ' || uploader.username, null::boolean,
         g.photographs || case when g.photographs = 1 then ' photograph' else ' photographs' end
           || ' | ' || to_char(g.first_added at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI:SS')
           || case when g.photographs = 1 then '' else ' to ' || to_char(g.last_added at time zone 'Asia/Kolkata', 'HH24:MI:SS') end || ' India time'
           || ' | batch ' || coalesce(l.batch_year::text, '-') || ' | ' || coalesce(l.house::text, '-') || ' | ' || coalesce(l.occasion::text, '-')
           || ' | caption: ' || coalesce(l.caption, '-') || case when l.deleted_at is null then '' else ' | REMOVED' end
  from groups g
  join listed l on l.id = g.first_id
  join public.profiles uploader on uploader.id = l.uploader_id
) checks
order by n;
