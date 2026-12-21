-- READ-ONLY post-check for 20261221180000_privilege_tidy.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1, 2 and 4 say false, the migration has not been applied (the detail shows what there is now).
-- Rights are read as Postgres writes them: r read, a add, w change, d remove; "role=..." before " | " is table-wide,
-- "column role=..." after it is per column. A role that is not named holds nothing.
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
  remover as (
    select pg_get_userbyid(p.proowner) as owner, r.rolsuper or r.rolbypassrls as unheld
    from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = to_regprocedure('public.remove_photo(uuid)')
  )
select * from (
  select 1 as n, 'CHANGED: app_flags: nobody but the owner holds any right (vouching_enabled() reads it as the owner)' as "check",
         (select rights from summary where name = 'app_flags') = ' | ' as ok,
         (select rights from summary where name = 'app_flags') as detail
  union all
  select 2, 'CHANGED: glance_guesses: the server reads client_hash and created_at, adds client_hash and removes; nobody else holds anything',
         (select rights from summary where name = 'glance_guesses')
           = 'service_role=d | client_hash service_role=ar created_at service_role=r',
         (select rights from summary where name = 'glance_guesses')
  union all
  select 3, 'glance_guesses_id_seq: nobody but its owner holds a right (adding a guess needs none)',
         (select rights from summary where name = 'glance_guesses_id_seq') = ' | ',
         (select rights from summary where name = 'glance_guesses_id_seq')
  union all
  select 4, 'CHANGED: photos_moderate lets through only a release: cleared and not removed',
         coalesce((select check_part not like '%deleted_by%' and check_part not like '%IS NOT NULL%'
                          and check_part like '%deleted_at IS NULL%' and check_part like '%moderation_status = %clear%'
                   from moderate), false),
         coalesce((select check_part from moderate), 'not there')
  union all
  select 5, 'vouching_enabled() still runs as its owner and members and visitors may still call it',
         coalesce((select p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
                          and has_function_privilege('authenticated', p.oid, 'execute')
                   from pg_proc p where p.oid = to_regprocedure('public.vouching_enabled()')), false),
         coalesce(to_regprocedure('public.vouching_enabled()')::text, 'not there')
  union all
  select 6, 'remove_photo runs as an owner that row security does not hold back, so removal never leans on photos_moderate',
         coalesce((select unheld from remover), false),
         coalesce((select owner || ' superuser or bypass=' || unheld from remover), 'remove_photo is not there')
  union all
  select 7, 'KEEP: switches', null::boolean,
         coalesce((select string_agg(key || '=' || enabled, ' ' order by key) from public.app_flags), 'none')
  union all
  select 8, 'KEEP: rows', null::boolean,
         (select 'photographs=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' clear=' || count(*) filter (where moderation_status = 'clear') from public.photos)
           || ' guesses=' || (select count(*) from public.glance_guesses)
  union all
  select 9, 'KEEP: photos_moderate''s USING part, command and roles', null::boolean,
         coalesce((select cmd || ' ' || roles || ' ' || using_part from moderate), 'not there')
  union all
  select 10, 'KEEP: every other row rule, every function, and every right on any other table, view or sequence', null::boolean,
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
