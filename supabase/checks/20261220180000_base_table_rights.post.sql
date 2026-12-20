-- READ-ONLY post-check for 20261220180000_base_table_rights.sql. Run it in the Supabase SQL editor AFTER applying.
-- It only reads. Every row with a true/false "ok" must say true, and the KEEP rows must equal the pre-check's.
-- If rows 2 to 7 say false, the migration has not been applied (the detail shows the rights there are now).
-- Rows 2 to 6 show each role's rights per table: "column role=letters", with r read, a add, w change. Nothing before
-- " | " means nobody but the owner holds a table-wide right. A role that is not named holds nothing.
with
  rel as (
    select name, to_regclass('public.' || name) as oid
    from unnest(array['profiles', 'vouches', 'photos', 'photo_tags', 'notifications', 'glance_guesses_id_seq']) as name
  ),
  summary as (
    select rel.name,
           coalesce((select string_agg(split_part(r::text, '/', 1), ' ' order by r::text)
                     from pg_class c, unnest(coalesce(c.relacl, '{}')) r
                     where c.oid = rel.oid and split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)), '')
           || ' | ' ||
           coalesce((select string_agg(a.attname || ' ' || split_part(r::text, '/', 1), ' ' order by a.attname, r::text)
                     from pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                     where a.attrelid = rel.oid and a.attnum > 0 and not a.attisdropped), '') as rights
    from rel
  ),
  -- What each table must show: the audit in packages/core/src/base-table-rights.ts, written the same way.
  wanted (name, rights) as (
    values
      ('profiles', ' | city authenticated=arw created_at authenticated=r girls_hostel authenticated=arw id authenticated=ar joining_year authenticated=arw junior_house authenticated=arw passout_year authenticated=arw profession authenticated=arw role authenticated=ar school_number authenticated=ar senior_house authenticated=arw status authenticated=ar updated_at authenticated=r username authenticated=arw'),
      ('vouches', ' | '),
      ('photos', ' | batch_year authenticated=ar capture_on authenticated=ar capture_year authenticated=ar created_at authenticated=r created_at service_role=r decade authenticated=r deleted_at authenticated=r deleted_at service_role=r deleted_by authenticated=r display_key authenticated=ar display_key service_role=rw height authenticated=ar height service_role=rw house authenticated=ar id authenticated=ar id service_role=r master_key authenticated=ar master_key service_role=r moderation_status authenticated=arw moderation_status service_role=rw occasion authenticated=ar occasion_note authenticated=ar thumb_key authenticated=ar thumb_key service_role=rw updated_at authenticated=r updated_at service_role=r upload_key authenticated=ar uploader_id authenticated=ar width authenticated=ar width service_role=rw'),
      ('photo_tags', ' | created_by authenticated=a photo_id authenticated=ar school_number authenticated=ar'),
      ('notifications', ' | actor_id authenticated=r created_at authenticated=r email_status authenticated=r id authenticated=r kind authenticated=r photo_id authenticated=r read_at authenticated=rw school_number authenticated=r user_id authenticated=r'),
      ('glance_guesses_id_seq', ' | ')
  ),
  verdict as (
    select w.name, coalesce(s.rights, 'not there') as rights, s.rights is not distinct from w.rights as ok
    from wanted w left join summary s on s.name = w.name
  )
select * from (
  select 1 as n, 'the five tables are there, each with row security on and forced' as "check",
         (select count(*) from rel join pg_class c on c.oid = rel.oid
          where c.relkind = 'r' and c.relrowsecurity and c.relforcerowsecurity) = 5 as ok,
         (select string_agg(rel.name || ' ' || coalesce((select (relrowsecurity and relforcerowsecurity)::text
                                                          from pg_class where oid = rel.oid), 'not there'), ', ')
          from rel where rel.name <> 'glance_guesses_id_seq') as detail
  union all
  select 2, 'profiles: members read every column, add the 12 onboarding columns, change the 8 profile-form columns; server and visitors nothing',
         (select ok from verdict where name = 'profiles'), (select rights from verdict where name = 'profiles')
  union all
  select 3, 'vouches: nobody holds any right (vouch_for runs as the owner)',
         (select ok from verdict where name = 'vouches'), (select rights from verdict where name = 'vouches')
  union all
  select 4, 'photos: members read every column, add a new photograph''s 15, change moderation_status; server reads 10, changes 5; visitors nothing',
         (select ok from verdict where name = 'photos'), (select rights from verdict where name = 'photos')
  union all
  select 5, 'photo_tags: members read photo_id and school_number, add a tag; server and visitors nothing',
         (select ok from verdict where name = 'photo_tags'), (select rights from verdict where name = 'photo_tags')
  union all
  select 6, 'notifications: members read every column, change read_at; server and visitors nothing',
         (select ok from verdict where name = 'notifications'), (select rights from verdict where name = 'notifications')
  union all
  select 7, 'glance_guesses_id_seq: nobody but its owner holds a right (adding a guess needs none)',
         (select ok from verdict where name = 'glance_guesses_id_seq'), (select rights from verdict where name = 'glance_guesses_id_seq')
  union all
  select 8, 'KEEP: photographs', null::boolean,
         (select 'photographs=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' clear=' || count(*) filter (where moderation_status = 'clear') from public.photos)
  union all
  select 9, 'KEEP: rows in the other four tables', null::boolean,
         'profiles=' || (select count(*) from public.profiles) || ' vouches=' || (select count(*) from public.vouches)
           || ' photo_tags=' || (select count(*) from public.photo_tags)
           || ' notifications=' || (select count(*) from public.notifications)
  union all
  select 10, 'KEEP: left untouched on purpose: temporary tables and rls_auto_enable', null::boolean,
         'temporary tables: ' || (select string_agg(role || '=' || has_database_privilege(role, current_database(), 'TEMP'), ' ' order by role)
                                  from unnest(array['anon', 'authenticated', 'service_role']) as role)
           || ' | rls_auto_enable: '
           || coalesce((select string_agg(coalesce(p.proacl::text, 'default rights'), ', ')
                        from pg_proc p where p.proname = 'rls_auto_enable'), 'not there')
) checks
order by n;
