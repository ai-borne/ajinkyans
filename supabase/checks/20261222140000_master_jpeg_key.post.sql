-- READ-ONLY post-check for 20261222140000_master_jpeg_key.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied, and uploads are still refused.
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
  select 1 as n, 'CHANGED: photos_master_key takes master.webp and master.jpg, both built from the id, and nothing else' as "check",
         coalesce((select proven and names = 2 and words like '%/master.webp%' and words like '%/master.jpg%'
                          and (length(words) - length(replace(words, '(id)::text', ''))) / length('(id)::text') = 2
                          and words not ilike '%like%' and words not like '%~%' from rule), false) as ok,
         coalesce((select words from rule), 'not there') as detail
  union all
  select 2, 'KEEP: photographs', null::boolean,
         (select 'all=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' newest change=' || coalesce(max(updated_at)::text, 'none') from public.photos)
  union all
  select 3, 'KEEP: every other rule on photographs, and every right on them', null::boolean,
         'rules ' || (select print from others) || ' rights ' || (select print from rights)
) checks
order by n;
