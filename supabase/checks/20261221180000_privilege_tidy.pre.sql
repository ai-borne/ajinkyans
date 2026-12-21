-- READ-ONLY pre-check for 20261221180000_privilege_tidy.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (if visitors opened a family link with a
-- wrong token in between, guesses= moves by that much). The SEE rows show today's rights; the rollback gives these back.
-- If rows 6 and 7 say false, the migration has probably been applied already: run the post-check instead.
-- Rights are read as Postgres writes them: r read, a add, w change, d remove, D empty, x reference, t trigger,
-- m maintain, U use; "role=..." before " | " is table-wide, "column role=..." after it is per column.
with
  rel as (
    select name, to_regclass('public.' || name) as oid
    from unnest(array['app_flags', 'glance_guesses', 'glance_guesses_id_seq']) as name
  ),
  summary as (
    select rel.name,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from pg_class c, unnest(coalesce(c.relacl, '{}')) r
                     where c.oid = rel.oid and split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '')
           || ' | ' ||
           coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname, r::text)
                     from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                     where a.attrelid = rel.oid and a.attnum > 0 and not a.attisdropped), '') as rights
    from rel
  ),
  moderate as (
    select pg_get_expr(polqual, polrelid) as using_part, pg_get_expr(polwithcheck, polrelid) as check_part,
           polcmd::text as cmd, polroles::regrole[]::text as roles
    from pg_policy where polrelid = 'public.photos'::regclass and polname = 'photos_moderate'
  ),
  -- Members' right to change a photograph's removal columns, table-wide or per column ("w" in their rights).
  member_removal as (
    select r::text as right_text
    from pg_class c, unnest(coalesce(c.relacl, '{}')) r
    where c.oid = 'public.photos'::regclass and split_part(r::text, '=', 1) = 'authenticated'
      and split_part(split_part(r::text, '=', 2), '/', 1) like '%w%'
    union all
    select a.attname || ' ' || r::text
    from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
    where a.attrelid = 'public.photos'::regclass and a.attname in ('deleted_at', 'deleted_by')
      and split_part(r::text, '=', 1) = 'authenticated' and split_part(split_part(r::text, '=', 2), '/', 1) like '%w%'
  ),
  remover as (
    select pg_get_userbyid(p.proowner) as owner, r.rolsuper or r.rolbypassrls as unheld
    from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = to_regprocedure('public.remove_photo(uuid)')
  ),
  named (tbl, col) as (
    values ('glance_guesses', 'client_hash'), ('glance_guesses', 'created_at'),
           ('photos', 'moderation_status'), ('photos', 'deleted_at')
  ),
  missing as (
    select string_agg(n.tbl || '.' || n.col, ', ' order by n.tbl, n.col) as list
    from named n
    where not exists (select 1 from information_schema.columns ic
                      where ic.table_schema = 'public' and ic.table_name = n.tbl and ic.column_name = n.col)
  )
select * from (
  select 1 as n, 'Phase 15b is applied: own_photo_ids is there' as "check",
         to_regprocedure('public.own_photo_ids()') is not null as ok,
         coalesce(to_regprocedure('public.own_photo_ids()')::text, 'not there') as detail
  union all
  select 2, 'retired_batch_captains is gone (Phase 14 dropped it), so there is nothing to narrow there',
         to_regclass('public.retired_batch_captains') is null,
         coalesce(to_regclass('public.retired_batch_captains')::text, 'gone')
  union all
  select 3, 'remove_photo runs as an owner that row security does not hold back, so removal never leans on photos_moderate',
         coalesce((select unheld from remover), false),
         coalesce((select owner || ' superuser or bypass=' || unheld from remover), 'remove_photo is not there')
  union all
  select 4, 'members cannot change deleted_at or deleted_by on photos (20261220180000 is in force)',
         not exists (select 1 from member_removal),
         coalesce((select string_agg(right_text, ', ') from member_removal), 'none')
  union all
  select 5, 'every column the migration names is there, and photos_moderate is there',
         (select list from missing) is null and exists (select 1 from moderate),
         coalesce('missing: ' || (select list from missing), 'all there')
           || case when exists (select 1 from moderate) then '' else ', photos_moderate not there' end
  union all
  select 6, 'TO TAKE AWAY: the server holds more than it uses on app_flags or glance_guesses',
         (select rights from summary where name = 'app_flags') <> ' | '
           or (select rights from summary where name = 'glance_guesses')
              <> 'service_role=d | client_hash service_role=ar created_at service_role=r',
         (select string_agg(name || ': ' || rights, '; ' order by name) from summary where name <> 'glance_guesses_id_seq')
  union all
  select 7, 'TO TAKE AWAY: photos_moderate still lets through a change that removes the photograph',
         coalesce((select check_part like '%deleted_by%' from moderate), false),
         coalesce((select check_part from moderate), 'not there')
  union all
  select 8, 'SEE: rights on app_flags today', null::boolean, (select rights from summary where name = 'app_flags')
  union all
  select 9, 'SEE: rights on glance_guesses today', null::boolean, (select rights from summary where name = 'glance_guesses')
  union all
  select 10, 'SEE: rights on glance_guesses_id_seq today (20261220180000 left nobody; the migration revokes again)',
         null::boolean, (select rights from summary where name = 'glance_guesses_id_seq')
  union all
  select 11, 'KEEP: switches', null::boolean,
         coalesce((select string_agg(key || '=' || enabled, ' ' order by key) from public.app_flags), 'none')
  union all
  select 12, 'KEEP: rows', null::boolean,
         (select 'photographs=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' clear=' || count(*) filter (where moderation_status = 'clear') from public.photos)
           || ' guesses=' || (select count(*) from public.glance_guesses)
  union all
  select 13, 'KEEP: photos_moderate''s USING part, command and roles', null::boolean,
         coalesce((select cmd || ' ' || roles || ' ' || using_part from moderate), 'not there')
  union all
  select 14, 'KEEP: every other row rule, every function, and every right on any other table, view or sequence', null::boolean,
         'rules ' || md5(coalesce((select string_agg(c.relname || '.' || p.polname || ':' || p.polcmd::text || ':' || p.polroles::text
                                         || ':' || coalesce(pg_get_expr(p.polqual, p.polrelid), '')
                                         || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
                                         ';' order by c.relname collate "C", p.polname collate "C")
                                  from pg_policy p join pg_class c on c.oid = p.polrelid
                                  where c.relnamespace = 'public'::regnamespace and p.polname <> 'photos_moderate'), ''))
           || ' functions ' || md5(coalesce((select string_agg(p.oid::regprocedure::text || ':' || md5(p.prosrc) || ':'
                                                             || coalesce(p.proacl::text, '-'), ';'
                                                             order by p.oid::regprocedure::text collate "C")
                                            from pg_proc p where p.pronamespace = 'public'::regnamespace), ''))
           || ' rights ' || md5(coalesce((select string_agg(
                                  c.relname || ':' || coalesce(c.relacl::text, '-') || ':'
                                    || coalesce((select string_agg(a.attname || ' ' || a.attacl::text, ',' order by a.attname)
                                                 from pg_attribute a
                                                 where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                                                   and a.attacl is not null), ''),
                                  ';' order by c.relname collate "C")
                                from pg_class c
                                where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
                                  and c.relname not in ('app_flags', 'glance_guesses', 'glance_guesses_id_seq')), ''))
) checks
order by n;
