-- READ-ONLY post-check for 20261227180000_clean_text.sql. Run it in the Supabase SQL editor AFTER applying. It only reads.
-- Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 5 say false, the migration has not been applied.
with
  known (fn, body, as_owner) as (
    values ('public.clean_text(text)', '7780328b5cc52bf0a484cb3738b51fb8', false),
           ('public.clean_member_text()', '5bc3fc0f55e165e99dadc77b9a17e44c', true)
  ),
  made as (
    select k.*, p.oid, p.prosecdef, p.proconfig, p.prosrc
    from known k left join pg_proc p on p.oid = to_regprocedure(k.fn)
  ),
  tidies (tab, name, columns) as (
    values ('public.posts', 'posts_clean_text', 'caption'),
           ('public.profiles', 'profiles_clean_text', 'city, profession'),
           ('public.photo_reports', 'photo_reports_clean_text', 'note')
  ),
  texts (kind, id, typed) as (
    select 'caption', id, caption from public.posts where caption is not null
    union all select 'city', id, city from public.profiles where city is not null
    union all select 'profession', id, profession from public.profiles where profession is not null
    union all select 'report note', id, note from public.photo_reports where note is not null
  ),
  shape as (
    select (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy) as row_rules,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conname <> 'profiles_username_letters') as table_rules,
           (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not in ('clean_text', 'clean_member_text')) as functions
  )
select * from (
  select 1 as n, 'CHANGED: the two functions are the ones the repository knows, and look names up nowhere else' as "check",
         (select bool_and(coalesce(prosecdef = as_owner and proconfig = array['search_path=""'] and md5(prosrc) = body, false)) from made) as ok,
         (select string_agg(fn || ' ' || coalesce(md5(prosrc), 'not there'), ', ' order by fn) from made) as detail
  union all
  select 2, 'nobody may call either of them',
         (select bool_and(coalesce(not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute')
                                   and not has_function_privilege('service_role', oid, 'execute'), false)) from made),
         'rights on the two functions'
  union all
  select 3, 'CHANGED: a caption, city, profession or report note is tidied before it is saved, new or changed',
         (select bool_and(exists (
            select 1 from pg_trigger t
            where t.tgrelid = tab::regclass and t.tgname = name and t.tgfoid = to_regprocedure('public.clean_member_text()') and t.tgtype = 23 and t.tgenabled = 'O'
              and (select string_agg(a.attname, ', ' order by a.attname) from pg_attribute a where a.attrelid = t.tgrelid and a.attnum = any(t.tgattr::smallint[])) = columns))
          from tidies),
         (select string_agg(name || ' (' || columns || ')', ', ') from tidies)
  union all
  select 4, 'CHANGED: a name is made of the characters the app allows, for every name there is',
         exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_username_letters' and contype = 'c' and convalidated
                   and strpos(pg_get_constraintdef(oid), $rule$COLLATE "C") ~ '^[A-Za-z0-9]([A-Za-z0-9 .''-]*[A-Za-z0-9.''-])?$'$rule$) > 0),
         coalesce((select pg_get_constraintdef(oid) from pg_constraint where conname = 'profiles_username_letters'), 'not there')
  union all
  select 5, 'the triggers on posts, profiles and reports are the ones the repository knows, and they are on',
         (select coalesce(string_agg(tgrelid::regclass::text || ' ' || tgname || ' ' || tgenabled::text, ', ' order by (tgrelid::regclass::text || ' ' || tgname) collate "C"), 'none')
          from pg_trigger where tgrelid in ('public.posts'::regclass, 'public.profiles'::regclass, 'public.photo_reports'::regclass) and not tgisinternal)
           = 'photo_reports photo_reports_cap O, photo_reports photo_reports_clean_text O, photo_reports photo_reports_note O, posts posts_clean_text O, profiles profiles_account_deletion O, profiles profiles_clean_text O, profiles profiles_lock O',
         (select coalesce(string_agg(tgrelid::regclass::text || ' ' || tgname || ' ' || tgenabled::text, ', ' order by (tgrelid::regclass::text || ' ' || tgname) collate "C"), 'none')
          from pg_trigger where tgrelid in ('public.posts'::regclass, 'public.profiles'::regclass, 'public.photo_reports'::regclass) and not tgisinternal)
  union all
  select 6, 'KEEP: every text and name that is saved', null::boolean,
         (select 'texts=' || count(*) || ' ' || md5(coalesce(string_agg(kind || id::text || typed, ';' order by kind, id), '')) from texts)
           || (select ' names=' || count(*) || ' ' || md5(coalesce(string_agg(id::text || username, ';' order by id), '')) from public.profiles)
  union all
  select 7, 'KEEP: every row rule, table rule, right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
