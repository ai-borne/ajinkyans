-- READ-ONLY pre-check for 20261226120000_photo_tag_limit.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph tagged between the two runs
-- changes them, so apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  counted as (
    select photo_id, count(*) as tags from public.photo_tags group by photo_id
  ),
  shape as (
    select (select md5(coalesce(string_agg(polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-') || coalesce(pg_get_expr(polwithcheck, polrelid), '-'),
                     ';' order by polname), '')) from pg_policy where polrelid = 'public.photo_tags'::regclass) as row_rules,
           (select md5(coalesce(string_agg(conname || pg_get_constraintdef(oid), ';' order by conname), ''))
            from pg_constraint where conrelid = 'public.photo_tags'::regclass) as table_rules,
           (select md5(coalesce(c.relacl::text, '-') || c.relrowsecurity::text || c.relforcerowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''))
            from pg_class c where c.oid = 'public.photo_tags'::regclass) as rights
  )
select * from (
  select 1 as n, 'the database does not hold photographs to a number of tags yet' as "check",
         to_regprocedure('public.enforce_photo_tag_limit()') is null
           and not exists (select 1 from pg_trigger where tgrelid = 'public.photo_tags'::regclass and tgname = 'photo_tags_limit') as ok,
         'enforce_photo_tag_limit and photo_tags_limit' as detail
  union all
  select 2, 'the only trigger on tags is the one the repository knows, and it is on',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photo_tags'::regclass and not tgisinternal) = 'photo_tags_notify O',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photo_tags'::regclass and not tgisinternal)
  union all
  select 3, 'no member, visitor or server key can move a tag to another photograph, so adding is the only way in',
         not exists (select 1 from pg_class c, aclexplode(c.relacl) r
                     where c.oid = 'public.photo_tags'::regclass and r.privilege_type ~ '^UPD' and r.grantee <> c.relowner)
           and not exists (select 1 from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0, aclexplode(a.attacl) r
                           where c.oid = 'public.photo_tags'::regclass and r.privilege_type ~ '^UPD' and r.grantee <> c.relowner),
         'rights on photo_tags'
  union all
  select 4, 'you are signed in as a role that row security does not hold back, so the count will see every tag',
         (select rolsuper or rolbypassrls from pg_roles where rolname = current_user),
         current_user::text
  union all
  select 5, 'KEEP: photographs that already have more than 20 tags (each keeps them all)', null::boolean,
         (select 'photographs=' || count(*) filter (where tags > 20) || ' most tags on one=' || coalesce(max(tags), 0) from counted)
  union all
  select 6, 'KEEP: tags', null,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photo_tags)
  union all
  select 7, 'KEEP: every row rule, table rule and right on tags', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights from shape)
) checks
order by n;
