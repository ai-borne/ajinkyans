-- READ-ONLY pre-check for 20261226180000_tag_id_readable.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Both rows with a true/false "ok" must say true; if one says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added with school numbers between
-- the two runs changes row 3, so apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  rights as (
    select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from pg_class c, unnest(coalesce(c.relacl, '{}')) r
                     where c.oid = 'public.photo_tags'::regclass and split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '')
           || ' | ' ||
           coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname, r::text)
                     from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                     where a.attrelid = 'public.photo_tags'::regclass and a.attnum > 0 and not a.attisdropped), '') as words
  ),
  others as (
    select md5(coalesce(string_agg(c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
             || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                          from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), ''),
             ';' order by c.relname collate "C"), '')) as print
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'photo_tags'
  ),
  row_rules as (
    select md5(coalesce(string_agg(polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
             || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polname), '')) as print
    from pg_policy where polrelid = 'public.photo_tags'::regclass
  )
select * from (
  select 1 as n, 'members cannot read a tag''s id yet, which is why adding school numbers is refused' as "check",
         not has_column_privilege('authenticated', 'public.photo_tags', 'id', 'select') as ok,
         'photo_tags.id' as detail
  union all
  select 2, 'the rights on tags are exactly the ones the repository knows',
         (select words from rights) = ' | created_by authenticated=a photo_id authenticated=ar school_number authenticated=ar',
         (select words from rights)
  union all
  select 3, 'KEEP: tags', null::boolean,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photo_tags)
  union all
  select 4, 'KEEP: the row rules on tags, and row security', null,
         (select print from row_rules) || (select ' on=' || relrowsecurity || ' forced=' || relforcerowsecurity
                                           from pg_class where oid = 'public.photo_tags'::regclass)
  union all
  select 5, 'KEEP: every right on every other table', null, (select print from others)
) checks
order by n;
