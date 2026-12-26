-- READ-ONLY post-check for 20261226120000_photo_tag_limit.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If row 1 says false, the migration has not been applied.
with
  fn as (
    select p.*, r.rolsuper or r.rolbypassrls as unheld
    from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = to_regprocedure('public.enforce_photo_tag_limit()')
  ),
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
  select 1 as n, 'CHANGED: each request that adds tags is counted once, after it, and the trigger is on' as "check",
         exists (select 1 from pg_trigger t join fn on fn.oid = t.tgfoid
                 where t.tgrelid = 'public.photo_tags'::regclass and t.tgname = 'photo_tags_limit'
                   and t.tgtype = 4 and t.tgnewtable = 'added' and t.tgenabled = 'O') as ok,
         'photo_tags_limit' as detail
  union all
  select 2, 'CHANGED: the function is the one the repository knows, runs as its owner and looks names up nowhere else',
         coalesce((select prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = 'f61effc734c838d06ef009496601d676' from fn), false),
         coalesce((select md5(prosrc) || ' ' || coalesce(array_to_string(proconfig, ','), 'no setting') from fn), 'not there')
  union all
  select 3, 'nobody may call the function: not a member, a visitor or the server',
         coalesce((select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute')
                          and not has_function_privilege('service_role', oid, 'execute') from fn), false),
         coalesce((select proacl::text from fn), 'not there')
  union all
  select 4, 'its owner is a role that row security does not hold back, so the count sees every tag',
         coalesce((select unheld from fn), false),
         coalesce((select pg_get_userbyid(proowner)::text from fn), 'not there')
  union all
  select 5, 'the notice to a tagged member is still sent, and there is no trigger on tags that the repository does not know',
         (select count(*) filter (where tgname = 'photo_tags_notify' and tgenabled = 'O') = 1
                 and count(*) filter (where tgname not in ('photo_tags_notify', 'photo_tags_limit')) = 0
          from pg_trigger where tgrelid = 'public.photo_tags'::regclass and not tgisinternal),
         (select string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname)
          from pg_trigger where tgrelid = 'public.photo_tags'::regclass and not tgisinternal)
  union all
  select 6, 'KEEP: photographs that already have more than 20 tags (each keeps them all)', null::boolean,
         (select 'photographs=' || count(*) filter (where tags > 20) || ' most tags on one=' || coalesce(max(tags), 0) from counted)
  union all
  select 7, 'KEEP: tags', null,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photo_tags)
  union all
  select 8, 'KEEP: every row rule, table rule and right on tags', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights from shape)
) checks
order by n;
