-- READ-ONLY post-check for 20261221120000_public_counts.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 4 say false, the migration has not been applied. Row 4 calls public_counts() once, as the editor's own
-- role, and compares its two numbers with the same figures counted straight from profiles.
-- Privileges are read as Postgres writes them: X = may call.
with
  fn as (
    select p.oid, p.prosecdef, p.provolatile, p.proconfig, md5(p.prosrc) as fingerprint,
           pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p where p.oid = to_regprocedure('public.public_counts()')
  ),
  called as (
    select case when exists (select 1 from fn)
             then query_to_xml('select alumni, batches from public.public_counts()', false, false, '') end as answer
  ),
  answer as (
    select coalesce(array_length(xpath('/table/row', c.answer), 1), 0) as rows_back,
           (xpath('/table/row/alumni/text()', c.answer))[1]::text as alumni,
           (xpath('/table/row/batches/text()', c.answer))[1]::text as batches
    from called c
  ),
  counted as (
    select count(*)::text as alumni, count(distinct p.passout_year)::text as batches
    from public.profiles p
    where p.status = 'vouched' or not public.vouching_enabled()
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
  select 1 as n, 'public_counts runs as its owner with an empty search_path, only reads, takes nothing and returns two integers' as "check",
         coalesce((select prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and args = ''
                          and result = 'TABLE(alumni integer, batches integer)' from fn), false) as ok,
         coalesce((select result || ' | ' || array_to_string(proconfig, ',') from fn), 'not there') as detail
  union all
  select 2, 'only visitors (anon) and signed-in members (authenticated) may call it: not the server, not every role',
         coalesce((select callers = 'anon=X authenticated=X' from fn), false),
         coalesce((select callers from fn), 'not there')
  union all
  select 3, 'its body is the one in the migration, with nothing added to the figures',
         coalesce((select fingerprint = 'b42505ea4dd3f9fea9c4eb71bc37cb1b' from fn), false),
         coalesce((select fingerprint from fn), 'not there')
  union all
  select 4, 'calling it gives one row, and its two numbers are the real figures counted straight from profiles',
         (select a.rows_back = 1 and a.alumni = c.alumni and a.batches = c.batches from answer a, counted c),
         (select 'rows=' || a.rows_back || ' alumni=' || coalesce(a.alumni, '-') || ' batches=' || coalesce(a.batches, '-')
                   || ' | counted alumni=' || c.alumni || ' batches=' || c.batches
          from answer a, counted c)
  union all
  select 5, 'visitors still may not read profiles, nor any column of one',
         not has_table_privilege('anon', 'public.profiles', 'select')
           and not has_any_column_privilege('anon', 'public.profiles', 'select'),
         'anon select on profiles: ' || has_any_column_privilege('anon', 'public.profiles', 'select')::text
  union all
  select 6, 'KEEP: profiles', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
  union all
  select 7, 'KEEP: every right on every table, view and sequence in public', null::boolean,
         'table rights=' || (select print from rights_print)
) checks
order by n;
