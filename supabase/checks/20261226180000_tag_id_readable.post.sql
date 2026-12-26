-- READ-ONLY post-check for 20261226180000_tag_id_readable.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Both rows with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied, and adding school numbers is still refused.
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
  select 1 as n, 'CHANGED: members can read a tag''s id' as "check",
         has_column_privilege('authenticated', 'public.photo_tags', 'id', 'select') as ok,
         'photo_tags.id' as detail
  union all
  select 2, 'that is the only right added: visitors and the server still have none, and nobody reads who added a tag or when',
         (select words from rights) = ' | created_by authenticated=a id authenticated=r photo_id authenticated=ar school_number authenticated=ar',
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
