-- READ-ONLY pre-check for 20261221160000_own_photo_ids.sql. Run it in the Supabase SQL editor BEFORE applying.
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
  select 1 as n, 'own_photo_ids is not there yet' as "check",
         to_regprocedure('public.own_photo_ids()') is null as ok,
         coalesce(to_regprocedure('public.own_photo_ids()')::text, 'not there') as detail
  union all
  select 2, 'Phase 14 is applied: the deletion preview is there',
         to_regprocedure('public.account_deletion_preview()') is not null,
         coalesce(to_regprocedure('public.account_deletion_preview()')::text, 'not there')
  union all
  select 3, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
           || ' photos=' || (select count(*) from public.photos)
           || ' removed photos=' || (select count(*) from public.photos where deleted_at is not null)
  union all
  select 4, 'KEEP: every right on every table, view and sequence in public', null::boolean,
         'table rights=' || (select print from rights_print)
) checks
order by n;
