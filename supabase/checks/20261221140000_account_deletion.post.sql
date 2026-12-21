-- READ-ONLY post-check for 20261221140000_account_deletion.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 1 to 7 say false, the migration has not been applied. Nothing here deletes or calls anything.
-- A rule of "empty" means the pointer is emptied when the member goes. Privileges are read as Postgres writes them:
-- X = may call; an empty list means nobody but the owner.
with
  refs as (
    select coalesce(string_agg(t.relname || '.' || a.attname || ' '
             || case c.confdeltype when 'a' then 'no action' when 'c' then 'cascade' when 'n' then 'empty'
                                   when 'r' then 'restrict' else 'default' end,
             ', ' order by t.relname collate "C", a.attname collate "C"), '') as list
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass
  ),
  fns as (
    select p.proname, p.prosecdef, p.provolatile, p.proconfig, p.prosrc,
           pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from unnest(coalesce(p.proacl, '{}')) r
                     where split_part(r::text, '=', 1) <> pg_get_userbyid(p.proowner)), '') as callers
    from pg_proc p
    where p.oid in (to_regprocedure('public.account_deletion_preview()'), to_regprocedure('public.guard_account_deletion()'),
                    to_regprocedure('public.other_admin(uuid)'))
  ),
  required as (
    select t.relname || '.' || a.attname as col, a.attnotnull as needed
    from pg_attribute a join pg_class t on t.oid = a.attrelid
    where t.relnamespace = 'public'::regnamespace
      and (t.relname, a.attname) in (('photo_tags', 'created_by'), ('vouches', 'vouched_by'), ('photos', 'uploader_id'))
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
      and c.relname not like 'retired_batch_captains%'
  )
select * from (
  select 1 as n, 'every reference to a member has the rule the migration wrote' as "check",
         (select list from refs) = 'archive_glance.created_by no action, member_blocks.blocked_id cascade, '
           || 'member_blocks.blocker_id cascade, notifications.actor_id cascade, notifications.user_id cascade, '
           || 'photo_likes.profile_id cascade, photo_reports.reporter_id cascade, photo_reports.resolved_by empty, '
           || 'photo_tags.created_by empty, photos.deleted_by empty, photos.uploader_id cascade, '
           || 'share_links.created_by cascade, vouches.subject_id cascade, vouches.vouched_by empty' as ok,
         (select list from refs) as detail
  union all
  select 2, 'a tag and a vouch may lose their maker; a photograph still needs its uploader',
         coalesce((select bool_and(case col when 'photos.uploader_id' then needed else not needed end) and count(*) = 3
                   from required), false),
         coalesce((select string_agg(col || ' required=' || needed, ', ' order by col) from required), 'none')
  union all
  select 3, 'the captains'' record (retired_batch_captains) is gone',
         to_regclass('public.retired_batch_captains') is null,
         coalesce(to_regclass('public.retired_batch_captains')::text, 'gone')
  union all
  select 4, 'the preview runs as its owner with an empty search_path, takes nothing, and only members may call it',
         coalesce((select prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and args = ''
                          and result = 'TABLE(photographs integer, likes integer, links integer, last_admin boolean)'
                          and callers = 'authenticated=X'
                   from fns where proname = 'account_deletion_preview'), false),
         coalesce((select result || ' | ' || callers from fns where proname = 'account_deletion_preview'), 'not there')
  union all
  select 5, 'the guard runs as its owner with an empty search_path before each profile goes, and nobody may call it',
         coalesce((select prosecdef and proconfig = array['search_path=""'] and callers = '' and result = 'trigger'
                   from fns where proname = 'guard_account_deletion'), false)
           and exists (select 1 from pg_trigger g
                       where g.tgrelid = 'public.profiles'::regclass and g.tgname = 'profiles_account_deletion'
                         and g.tgfoid = to_regprocedure('public.guard_account_deletion()') and g.tgtype = 11
                         and g.tgenabled = 'O'),
         coalesce((select 'callers=' || callers from fns where proname = 'guard_account_deletion'), 'not there')
  union all
  select 6, 'the helper runs as the caller with an empty search_path, and nobody may call it',
         coalesce((select not prosecdef and provolatile = 's' and proconfig = array['search_path=""'] and callers = ''
                          and args = 'p_profile uuid' and result = 'uuid'
                   from fns where proname = 'other_admin'), false),
         coalesce((select 'callers=' || callers from fns where proname = 'other_admin'), 'not there')
  union all
  select 7, 'the three bodies are the ones in the migration',
         coalesce((select md5(string_agg(proname || ':' || prosrc, ';' order by proname collate "C")) from fns)
                  = 'b1e2dbb7eb92ad2d2be8e33342f8d4b1', false),
         coalesce((select md5(string_agg(proname || ':' || prosrc, ';' order by proname collate "C")) from fns), 'not there')
  union all
  select 8, 'there is at least one admin',
         exists (select 1 from public.profiles where role = 'admin'),
         'admins=' || (select count(*) from public.profiles where role = 'admin')
  union all
  select 9, 'KEEP: rows', null::boolean,
         'profiles=' || (select count(*) from public.profiles)
           || ' photos=' || (select count(*) from public.photos)
           || ' photo_tags=' || (select count(*) from public.photo_tags)
           || ' photo_likes=' || (select count(*) from public.photo_likes)
           || ' photo_reports=' || (select count(*) from public.photo_reports)
           || ' notifications=' || (select count(*) from public.notifications)
           || ' vouches=' || (select count(*) from public.vouches)
           || ' share_links=' || (select count(*) from public.share_links)
           || ' member_blocks=' || (select count(*) from public.member_blocks)
           || ' archive_glance=' || (select count(*) from public.archive_glance)
  union all
  select 10, 'KEEP: rows that name a member who would leave an empty pointer behind', null::boolean,
         'removed photos with a remover=' || (select count(*) from public.photos where deleted_by is not null)
           || ' tags with a maker=' || (select count(*) from public.photo_tags where created_by is not null)
           || ' vouches with a voucher=' || (select count(*) from public.vouches where vouched_by is not null)
  union all
  select 11, 'KEEP: every right on every table, view and sequence in public (the captains'' record aside)', null::boolean,
         'table rights=' || (select print from rights_print)
) checks
order by n;
