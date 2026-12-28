-- READ-ONLY pre-check for 20261230130000_one_space_in_names.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something saved between the two runs changes them, so
-- apply soon after this).
-- Row 2 false: it lists each saved name that would change. Row 3 false: it lists names that would then be taken twice. Nothing is decided
-- for a member: both wait for Sunil's yes.
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  names as (select id, username, regexp_replace(username, ' {2,}', ' ', 'g') as saved from public.profiles),
  changing as (select * from names where saved <> username),
  twice as (select lower(saved) as name, string_agg(id::text, ', ' order by id) as members from names group by lower(saved) having count(*) > 1),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('one_space_in_name')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'profiles_username_one_space')
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('profiles_one_space')) as triggers
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regprocedure('public.one_space_in_name()') is null
           and not exists (select 1 from pg_trigger where tgname = 'profiles_one_space')
           and not exists (select 1 from pg_constraint where conname = 'profiles_username_one_space') as ok,
         'one function, one trigger, one rule' as detail
  union all
  select 2, 'no saved name has two spaces in a row',
         not exists (select 1 from changing),
         (select count(*) from changing) || ' to change'
           || coalesce(': ' || (select string_agg(id || ': "' || username || '" becomes "' || saved || '"', '; ') from (select * from changing order by id limit 50) listed), '')
  union all
  select 3, 'no name would be taken twice',
         not exists (select 1 from twice),
         (select count(*) from twice) || ' taken twice'
           || coalesce(': ' || (select string_agg('"' || name || '" by ' || members, '; ') from (select * from twice order by name limit 50) listed), '')
  union all
  select 4, 'KEEP: every saved name',
         null::boolean,
         (select 'names=' || count(*) || ' ' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
  union all
  select 5, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
