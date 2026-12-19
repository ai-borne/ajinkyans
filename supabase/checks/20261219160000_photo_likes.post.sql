-- READ-ONLY post-check for 20261219160000_photo_likes.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 7 say false, the migration has not been applied.
-- Privileges are read as Postgres writes them: r = read, a = add, d = remove, w = change; rule kinds likewise.
with
  fn as (
    select p.oid, p.proname, p.prosecdef, p.proconfig, md5(p.prosrc) as fingerprint
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
  ),
  likes as (select to_regclass('public.photo_likes') as oid),
  summary as (select to_regprocedure('public.photo_like_summary(uuid[])') as oid),
  notify as (select to_regprocedure('public.notify_photo_like()') as oid),
  -- Who other than the owner holds a right on the table, or on one of its columns, and which.
  table_rights as (
    select split_part(a::text, '/', 1) as item
    from pg_class c, unnest(coalesce(c.relacl, '{}')) a
    where c.oid = (select oid from likes) and split_part(a::text, '=', 1) <> (select pg_get_userbyid(relowner) from pg_class where oid = c.oid)
  ),
  column_rights as (
    select att.attname::text as col, split_part(a::text, '/', 1) as item
    from pg_attribute att, unnest(coalesce(att.attacl, '{}')) a
    where att.attrelid = (select oid from likes) and att.attnum > 0 and not att.attisdropped
  ),
  callers as (
    select role,
           coalesce(has_function_privilege(role, (select oid from summary), 'execute'), false) as summary,
           coalesce(has_function_privilege(role, (select oid from notify), 'execute'), false) as notify
    from unnest(array['authenticated', 'anon', 'service_role']) as role
  ),
  everyone as (
    select exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid in ((select oid from summary), (select oid from notify)) and a.grantee = 0
    ) as may
  ),
  rules as (
    select string_agg(pol.polname || ':' || pol.polcmd::text || ':' || array_to_string(array(select rolname from pg_roles where oid = any(pol.polroles)), ','), ' ' order by pol.polname) as list
    from pg_policy pol where pol.polrelid = (select oid from likes)
  ),
  actor_rule as (
    select c.confdeltype::text as on_delete
    from pg_constraint c
    where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_actor_id_fkey'
  )
select * from (
  select 1 as n, 'photo_likes exists with row security on and forced, and an index on photo_id' as "check",
         coalesce((select relrowsecurity and relforcerowsecurity from pg_class where oid = (select oid from likes)), false)
           and exists (select 1 from pg_index i where i.indrelid = (select oid from likes)
                         and pg_get_indexdef(i.indexrelid) like '%(photo_id)')
           as ok,
         coalesce((select 'row security=' || relrowsecurity || ' forced=' || relforcerowsecurity from pg_class
                   where oid = (select oid from likes)), 'not there') as detail
  union all
  select 2, 'photo_likes has exactly three rules, for members only: read (r), add (a) and remove (d) their own; none to change',
         coalesce((select list from rules), '') =
           'photo_likes_delete:d:authenticated photo_likes_insert:a:authenticated photo_likes_select:r:authenticated',
         coalesce((select list from rules), 'no rules')
  union all
  select 3, 'members may read the three columns, add with photo_id only, and remove; nobody else holds a right',
         (select oid from likes) is not null
           and (select array_agg(item order by item) from table_rights) = array['authenticated=d']
           and (select array_agg(col || ' ' || item order by col) from column_rights) =
               array['created_at authenticated=r', 'photo_id authenticated=ar', 'profile_id authenticated=r'],
         coalesce((select string_agg(item, ' ') from table_rights), 'none') || ' | '
           || coalesce((select string_agg(col || ' ' || item, ' ' order by col) from column_rights), 'none')
  union all
  select 4, 'photo_like_summary exists once, with the body the migration wrote, as owner with an empty search_path',
         (select count(*) from fn where proname = 'photo_like_summary') = 1
           and coalesce((select fingerprint = '57029184ada6d48215fb33fedbc39332' and prosecdef and proconfig = array['search_path=""']
                         from fn where oid = (select oid from summary)), false),
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'photo_like_summary'), 'not there')
  union all
  select 5, 'notify_photo_like exists once, with the body the migration wrote, as owner with an empty search_path, fired after each new like',
         (select count(*) from fn where proname = 'notify_photo_like') = 1
           and coalesce((select fingerprint = '0a9141bfef883bd9bb52ff92d3ceecba' and prosecdef and proconfig = array['search_path=""']
                         from fn where oid = (select oid from notify)), false)
           and exists (select 1 from pg_trigger t where t.tgrelid = (select oid from likes) and t.tgname = 'photo_likes_notify'
                         and t.tgfoid = (select oid from notify) and t.tgtype = 5 and t.tgenabled = 'O'),
         coalesce((select string_agg(fingerprint, ', ') from fn where proname = 'notify_photo_like'), 'not there')
  union all
  select 6, 'only authenticated may call photo_like_summary; nobody may call notify_photo_like directly; nothing to everyone',
         (select oid from summary) is not null and (select oid from notify) is not null
           and (select summary from callers where role = 'authenticated')
           and not exists (select 1 from callers where role <> 'authenticated' and summary)
           and not exists (select 1 from callers where notify)
           and not (select may from everyone),
         (select string_agg(role || ' summary=' || summary || ' notify=' || notify, ' ' order by role) from callers)
           || ' everyone=' || (select may from everyone)
  union all
  select 7, 'one like notice per uploader, liker and photograph; notices go with the member they name (removal code c)',
         coalesce(pg_get_indexdef(to_regclass('public.notifications_photo_like_once_idx'))
           like '%UNIQUE INDEX%(user_id, actor_id, photo_id) WHERE (kind = ''photo_like''::text)', false)
           and coalesce((select on_delete = 'c' from actor_rule), false),
         coalesce((select 'removal code ' || on_delete from actor_rule), 'no actor rule') || ', '
           || coalesce(pg_get_indexdef(to_regclass('public.notifications_photo_like_once_idx')), 'no unique rule')
  union all
  select 8, 'photo_likes starts empty, and there is no like notice yet',
         -- A case, not "and", so the count is only asked for once the table is known to be there.
         case when (select oid from likes) is null then false
              else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.photo_likes', false, true, '')))[1]::text = '0'
                   and not exists (select 1 from public.notifications where kind = 'photo_like') end,
         case when (select oid from likes) is null then 'not there'
              else 'likes=' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.photo_likes', false, true, '')))[1]::text end
  union all
  select 9, 'KEEP: photographs', null::boolean,
         'photos=' || (select count(*) from public.photos)
         || ' not_removed=' || (select count(*) from public.photos where deleted_at is null)
  union all
  select 10, 'KEEP: notices', null::boolean,
         'notifications=' || (select count(*) from public.notifications)
         || coalesce(' ' || (select string_agg(kind || '=' || total, ' ' order by kind)
                             from (select kind, count(*) as total from public.notifications group by kind) by_kind), '')
) checks
order by n;
