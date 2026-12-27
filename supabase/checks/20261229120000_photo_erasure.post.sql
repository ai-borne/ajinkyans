-- READ-ONLY post-check for 20261229120000_photo_erasure.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied.
with
  mine (fn) as (
    values ('public.removed_photo_ids(integer)'), ('public.note_photos_erased(uuid[])')
  ),
  known (fn, body) as (
    values ('public.removed_photo_ids(integer)', 'b5c163af30b3aa774dcbf52cf0b80c33'), ('public.note_photos_erased(uuid[])', '19c3eb6c05bb9791706dc31592ff37c7')
  ),
  made as (
    select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc, p.proowner
    from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)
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
  select 1 as n, 'CHANGED: the two functions are the ones the repository knows, run as their owner and look names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'only the server may call them: no member and no visitor',
         (select bool_and(coalesce(has_function_privilege('service_role', oid, 'execute')
                                   and not has_function_privilege('authenticated', oid, 'execute')
                                   and not has_function_privilege('anon', oid, 'execute'), false)) from made),
         'rights on the two functions'
  union all
  select 3, 'the list of erased ones is out of reach of the API: row security is on, with no row rule and no right for anyone',
         coalesce((select c.relrowsecurity and not exists (select 1 from pg_policy where polrelid = c.oid)
                          and not exists (select 1 from aclexplode(c.relacl) r where r.grantee <> c.relowner)
                          and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null)
                   from pg_class c where c.oid = to_regclass('public.erased_photos')), false),
         coalesce((select relacl::text from pg_class where oid = to_regclass('public.erased_photos')), 'none or not there')
  union all
  select 4, 'a note goes with its photograph, and there is one for each',
         (select count(*) from pg_constraint
          where conrelid = to_regclass('public.erased_photos')
            and ((contype = 'f' and confrelid = 'public.photos'::regclass and confdeltype = 'c') or contype = 'p')) = 2,
         'the rules on erased_photos'
  union all
  select 5, 'the index of removed photographs is there and in use',
         exists (select 1 from pg_index i where i.indexrelid = to_regclass('public.photos_removed_at_idx')
                 and i.indisvalid and pg_get_expr(i.indpred, i.indrelid) = '(deleted_at IS NOT NULL)'),
         coalesce(pg_get_indexdef(to_regclass('public.photos_removed_at_idx')), 'not there')
  union all
  select 6, 'the owner of the functions is a role that row security does not hold back, so the list sees every row',
         (select bool_and(coalesce(r.rolsuper or r.rolbypassrls, false)) from made left join pg_roles r on r.oid = made.proowner),
         (select coalesce(string_agg(distinct pg_get_userbyid(proowner)::text, ', '), 'not there') from made)
  union all
  select 7, 'KEEP: photographs, and how many of them are removed', null::boolean,
         (select 'all=' || count(*) || ' removed=' || count(deleted_at) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 8, 'KEEP: removed photographs whose files the app will erase on its first day, once it is deployed', null,
         (select 'by their member=' || count(*) filter (where deleted_by = uploader_id and deleted_at < now() - interval '7 days')
                 || ' taken down=' || count(*) filter (where deleted_by is distinct from uploader_id and deleted_at < now() - interval '180 days') from public.photos)
  union all
  select 9, 'KEEP: every row rule and table rule on photographs, and every right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
