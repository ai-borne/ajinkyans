-- READ-ONLY pre-check for 20261221140000_account_deletion.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match.
-- SAVE the SAVE row somewhere safe: it is who was batch captain, and the migration removes that record for good.
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
-- A rule of "empty" means the pointer is emptied when the member goes; "no action" means the member cannot go.
with
  refs as (
    select coalesce(string_agg(t.relname || '.' || a.attname || ' '
             || case c.confdeltype when 'a' then 'no action' when 'c' then 'cascade' when 'n' then 'empty'
                                   when 'r' then 'restrict' else 'default' end,
             ', ' order by t.relname collate "C", a.attname collate "C"), '') as list
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass and t.relname <> 'retired_batch_captains'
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
  select 1 as n, 'account_deletion_preview is not there yet' as "check",
         to_regprocedure('public.account_deletion_preview()') is null as ok,
         coalesce(to_regprocedure('public.account_deletion_preview()')::text, 'not there') as detail
  union all
  select 2, 'every reference to a member is as it is live today (the captains'' record aside)',
         (select list from refs) = 'archive_glance.created_by no action, member_blocks.blocked_id cascade, '
           || 'member_blocks.blocker_id cascade, notifications.actor_id cascade, notifications.user_id cascade, '
           || 'photo_likes.profile_id cascade, photo_reports.reporter_id cascade, photo_reports.resolved_by empty, '
           || 'photo_tags.created_by no action, photos.deleted_by no action, photos.uploader_id no action, '
           || 'share_links.created_by cascade, vouches.subject_id cascade, vouches.vouched_by no action',
         (select list from refs)
  union all
  select 3, 'there is at least one admin',
         exists (select 1 from public.profiles where role = 'admin'),
         'admins=' || (select count(*) from public.profiles where role = 'admin')
  union all
  select 4, 'SAVE: who was batch captain (year:captain by appointer); the migration removes this record', null::boolean,
         case when to_regclass('public.retired_batch_captains') is null then 'not there'
              else coalesce((xpath('/table/row/saved/text()', query_to_xml(
                     'select string_agg(passout_year || '':'' || profile_id || '' by '' || appointed_by, '', ''
                                        order by passout_year) as saved
                      from public.retired_batch_captains', false, false, '')))[1]::text, 'none') end
  union all
  select 5, 'KEEP: rows', null::boolean,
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
  select 6, 'KEEP: rows that name a member who would leave an empty pointer behind', null::boolean,
         'removed photos with a remover=' || (select count(*) from public.photos where deleted_by is not null)
           || ' tags with a maker=' || (select count(*) from public.photo_tags where created_by is not null)
           || ' vouches with a voucher=' || (select count(*) from public.vouches where vouched_by is not null)
  union all
  select 7, 'KEEP: every right on every table, view and sequence in public (the captains'' record aside)', null::boolean,
         'table rights=' || (select print from rights_print)
) checks
order by n;
