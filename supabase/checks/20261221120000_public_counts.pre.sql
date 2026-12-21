-- READ-ONLY pre-check for 20261221120000_public_counts.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match.
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  rights_print as (
    select md5(coalesce(string_agg(
             c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
               || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                            from pg_attribute a
                            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), ''),
             ';' order by c.relname collate "C"), '')) as print
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
  )
select * from (
  select 1 as n, 'public_counts is not there yet' as "check",
         to_regprocedure('public.public_counts()') is null as ok,
         coalesce(to_regprocedure('public.public_counts()')::text, 'not there') as detail
  union all
  select 2, 'the base table rights are applied: visitors may not read profiles, nor any column of one',
         not has_table_privilege('anon', 'public.profiles', 'select')
           and not has_any_column_privilege('anon', 'public.profiles', 'select'),
         'anon select on profiles: ' || has_any_column_privilege('anon', 'public.profiles', 'select')::text
  union all
  select 3, 'KEEP: profiles', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
  union all
  select 4, 'KEEP: every right on every table, view and sequence in public', null::boolean,
         'table rights=' || (select print from rights_print)
) checks
order by n;
