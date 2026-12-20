-- READ-ONLY pre-check for 20261220160000_glance_read_only.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP row: the post-check prints the same row, and it must match.
-- If row 3 says false, the fix has probably been applied already: run the post-check instead.
-- Privileges are read as Postgres writes them: r read, a add, w change, d remove, D empty, x reference, t trigger, m maintain.
with
  glance as (
    select c.oid, c.relowner, c.relacl from pg_class c where c.oid = to_regclass('public.archive_glance')
  ),
  rights as (
    select coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from glance g, unnest(coalesce(g.relacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(g.relowner)), '') as list
  ),
  service as (
    select split_part(r::text, '=', 2) as held
    from glance g, unnest(coalesce(g.relacl, '{}')) r
    where split_part(r::text, '=', 1) = 'service_role'
  )
select * from (
  select 1 as n, 'Phase 11 is applied: archive_glance has its end time and the server may not add or change it' as "check",
         exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'archive_glance' and column_name = 'expires_at')
           and coalesce((select split_part(held, '/', 1) !~ '[aw]' from service), false) as ok,
         coalesce((select list from rights), 'archive_glance not there') as detail
  union all
  select 2, 'signed-in members and visitors hold no right on archive_glance',
         not exists (select 1 from glance g, unnest(coalesce(g.relacl, '{}')) r
                     where split_part(r::text, '=', 1) in ('anon', 'authenticated', '')),
         coalesce((select list from rights), 'archive_glance not there')
  union all
  select 3, 'the service role holds more than read on archive_glance (what this fix takes away)',
         coalesce((select split_part(held, '/', 1) <> 'r' from service), false),
         coalesce((select 'service_role=' || split_part(held, '/', 1) from service), 'service_role holds nothing')
  union all
  select 4, 'KEEP: the whole-archive family link', null::boolean,
         'archive_glance=' || (select count(*) from public.archive_glance)
) checks
order by n;
