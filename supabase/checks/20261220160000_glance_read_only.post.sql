-- READ-ONLY post-check for 20261220160000_glance_read_only.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP row must equal the pre-check's.
-- If row 1 says false, the fix has not been applied. Afterwards, run Phase 11's post-check again: all rows ok.
with
  glance as (
    select c.oid, c.relowner, c.relacl from pg_class c where c.oid = to_regclass('public.archive_glance')
  ),
  rights as (
    select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from glance g, unnest(coalesce(g.relacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(g.relowner)), '')
           || ' | ' ||
           coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname)
                     from glance g join pg_attribute a on a.attrelid = g.oid, unnest(coalesce(a.attacl, '{}')) r
                     where a.attnum > 0 and not a.attisdropped), '') as list
  )
select * from (
  select 1 as n, 'the service role may only read archive_glance, and nobody else holds any right on it' as "check",
         coalesce((select list from rights), '') = 'service_role=r | ' as ok,
         coalesce((select list from rights), 'archive_glance not there') as detail
  union all
  select 2, 'the old link''s end time is still there, so it keeps working until it ends',
         exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'archive_glance' and column_name = 'expires_at'),
         coalesce((select count(*)::text || ' row(s)' from public.archive_glance), 'not there')
  union all
  select 3, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
) checks
order by n;
