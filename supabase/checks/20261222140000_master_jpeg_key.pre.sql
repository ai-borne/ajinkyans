-- READ-ONLY pre-check for 20261222140000_master_jpeg_key.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (if a photograph was removed, held or
-- released in between, the photographs row moves by that much).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  rule as (
    select convalidated as proven, pg_get_constraintdef(oid) as words,
           (length(pg_get_constraintdef(oid)) - length(replace(pg_get_constraintdef(oid), '/master.', ''))) / length('/master.') as names
    from pg_constraint where conrelid = 'public.photos'::regclass and conname = 'photos_master_key'
  ),
  others as (
    select md5(coalesce(string_agg(conname || ':' || pg_get_constraintdef(oid), ';' order by conname collate "C"), '')) as print
    from pg_constraint where conrelid = 'public.photos'::regclass and conname <> 'photos_master_key'
  ),
  rights as (
    select md5(coalesce(c.relacl::text, '-') || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
             from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null), '')) as print
    from pg_class c where c.oid = 'public.photos'::regclass
  )
select * from (
  select 1 as n, 'photos_master_key still takes master.webp alone, which is why uploads are refused' as "check",
         coalesce((select names = 1 and words like '%/master.webp%' from rule), false) as ok,
         coalesce((select words from rule), 'not there') as detail
  union all
  select 2, 'every saved photograph passes the wider rule',
         not exists (select 1 from public.photos p
                     where p.master_key not in ('photos/' || p.id::text || '/master.webp', 'photos/' || p.id::text || '/master.jpg')),
         (select count(*) filter (where master_key like '%/master.webp') || ' webp, '
                 || count(*) filter (where master_key like '%/master.jpg') || ' jpg' from public.photos)
  union all
  select 3, 'KEEP: photographs', null::boolean,
         (select 'all=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' newest change=' || coalesce(max(updated_at)::text, 'none') from public.photos)
  union all
  select 4, 'KEEP: every other rule on photographs, and every right on them', null::boolean,
         'rules ' || (select print from others) || ' rights ' || (select print from rights)
) checks
order by n;
