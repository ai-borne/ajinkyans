-- READ-ONLY post-check for 20261221160000_own_photo_ids.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 and 2 say false, the migration has not been applied. Nothing here calls the function.
-- Privileges are read as Postgres writes them: X = may call; an empty list means nobody but the owner.
with
  fn as (
    select p.prosecdef, p.provolatile, p.proconfig, p.prosrc,
           pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p
    where p.oid = to_regprocedure('public.own_photo_ids()')
  ),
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
  select 1 as n, 'own_photo_ids runs as its owner with an empty search_path, takes nothing, and only members may call it' as "check",
         coalesce((select prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and args = ''
                          and result = 'TABLE(id uuid)' and callers = 'authenticated=X' from fn), false) as ok,
         coalesce((select result || ' | ' || callers from fn), 'not there') as detail
  union all
  select 2, 'its body is the one in the migration',
         coalesce((select md5(prosrc) from fn) = 'dae86fdfc16f4bafd2c43497d616d1f1', false),
         coalesce((select md5(prosrc) from fn), 'not there')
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
