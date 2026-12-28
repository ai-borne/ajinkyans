-- READ-ONLY pre-check for 20270103120000_tag_numbers.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Both rows with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something added between the two runs changes row 3, so
-- apply soon after this).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  known (fn, body) as (
    values ('feed_photos', '58c94c017560bc07028cfaf82db42db4'), ('feed_posts', '4ea09cd82175a5d1271b063bcb900f05')
  ),
  -- By name, so a second function of the same name would show as well.
  lists as (select k.*, p.oid, p.prosecdef, p.provolatile, p.proconfig, p.prosrc
            from known k left join pg_proc p on p.proname = k.fn and p.pronamespace = 'public'::regnamespace),
  shape as (
    select (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.provolatile::text || p.prosecdef::text || coalesce(p.proacl::text, '-'), ';'
                       order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not in ('feed_posts', 'feed_photos')) as functions,
           (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                       || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                       || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                       ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')) as rights
  )
select * from (
  select 1 as n, 'the two lists are the ones the repository knows, before this change' as "check",
         (select count(*) = 2 and bool_and(coalesce(md5(prosrc) = body, false)) from lists) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from lists) as detail
  union all
  select 2, 'they run as the member who asks, may write their count, and look names up nowhere else',
         (select bool_and(coalesce(not prosecdef and provolatile = 'v' and proconfig = array['search_path=""'], false)) from lists),
         'feed_photos, feed_posts'
  union all
  select 3, 'KEEP: members, photographs and tags', null::boolean,
         (select 'members=' || count(*) from public.profiles) || (select ' photographs=' || count(*) from public.photos)
           || (select ' tags=' || count(*) from public.photo_tags)
  union all
  select 4, 'KEEP: every other function, and every right and row rule', null,
         (select 'functions ' || functions || ' rules ' || rules || ' rights ' || rights from shape)
) checks
order by n;
