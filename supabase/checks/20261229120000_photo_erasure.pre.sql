-- READ-ONLY pre-check for 20261229120000_photo_erasure.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added or removed between the two runs
-- changes them, so apply soon after this).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  mine (fn) as (
    values ('public.removed_photo_ids(integer)'), ('public.note_photos_erased(uuid[])')
  ),
  shape as (
    select (select md5(coalesce(string_agg(polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-') || coalesce(pg_get_expr(polwithcheck, polrelid), '-'),
                     ';' order by polname), '')) from pg_policy where polrelid = 'public.photos'::regclass) as row_rules,
           (select md5(coalesce(string_agg(conname || pg_get_constraintdef(oid), ';' order by conname), ''))
            from pg_constraint where conrelid = 'public.photos'::regclass) as table_rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'erased_photos') as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.oid not in (select to_regprocedure(fn) from mine where to_regprocedure(fn) is not null)) as functions
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regclass('public.erased_photos') is null and to_regclass('public.photos_removed_at_idx') is null
           and not exists (select 1 from mine where to_regprocedure(fn) is not null) as ok,
         coalesce((select string_agg(fn, ', ') from mine where to_regprocedure(fn) is not null), 'none of its functions') as detail
  union all
  select 2, 'every removed photograph has the time it was removed, and none is in the future',
         not exists (select 1 from public.photos where deleted_at > now() or (deleted_at is null and deleted_by is not null)),
         (select count(*) || ' removed' from public.photos where deleted_at is not null)
  union all
  select 3, 'you are signed in as a role that row security does not hold back, so the list will see every row',
         (select rolsuper or rolbypassrls from pg_roles where rolname = current_user),
         current_user::text
  union all
  select 4, 'KEEP: photographs, and how many of them are removed', null::boolean,
         (select 'all=' || count(*) || ' removed=' || count(deleted_at) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 5, 'KEEP: removed photographs whose files the app will erase on its first day, once it is deployed', null,
         (select 'by their member=' || count(*) filter (where deleted_by = uploader_id and deleted_at < now() - interval '7 days')
                 || ' taken down=' || count(*) filter (where deleted_by is distinct from uploader_id and deleted_at < now() - interval '180 days') from public.photos)
  union all
  select 6, 'KEEP: every row rule and table rule on photographs, and every right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
