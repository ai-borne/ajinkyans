-- READ-ONLY pre-check for 20261220180000_base_table_rights.sql. Run it in the Supabase SQL editor BEFORE applying.
-- It only reads. Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (if members uploaded, tagged or were
-- notified in between, those counts move by that much). The SEE rows show today's rights; the rollback gives these back.
-- If row 3 says false, the migration has probably been applied already: run the post-check instead.
-- Rights are read as Postgres writes them: r read, a add, w change, d remove, D empty, x reference, t trigger,
-- m maintain, U use; "role=..." before " | " is table-wide, "column role=..." after it is per column.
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
  table_wide as (
    select rel.name, split_part(r::text, '=', 1) as grantee
    from rel join pg_class c on c.oid = rel.oid, unnest(coalesce(c.relacl, '{}')) r
    where split_part(r::text, '=', 1) <> pg_get_userbyid(c.relowner)
  ),
  -- Every column the migration names, by table.
  named (tbl, col) as (
    select 'profiles', unnest(array['id', 'username', 'school_number', 'joining_year', 'passout_year', 'junior_house',
      'senior_house', 'girls_hostel', 'city', 'profession', 'status', 'role', 'created_at', 'updated_at'])
    union all
    select 'photos', unnest(array['id', 'uploader_id', 'display_key', 'master_key', 'capture_year', 'decade', 'batch_year',
      'house', 'occasion', 'occasion_note', 'deleted_at', 'deleted_by', 'created_at', 'capture_on', 'moderation_status',
      'upload_key', 'thumb_key', 'width', 'height', 'updated_at'])
    union all
    select 'photo_tags', unnest(array['photo_id', 'school_number', 'created_by'])
    union all
    select 'notifications', unnest(array['id', 'user_id', 'kind', 'photo_id', 'school_number', 'actor_id', 'read_at',
      'email_status', 'created_at'])
  ),
  missing as (
    select string_agg(n.tbl || '.' || n.col, ', ' order by n.tbl, n.col) as list
    from named n
    where not exists (select 1 from information_schema.columns ic
                      where ic.table_schema = 'public' and ic.table_name = n.tbl and ic.column_name = n.col)
  )
select * from (
  select 1 as n, 'the five tables are there, each with row security on and forced' as "check",
         (select count(*) from rel join pg_class c on c.oid = rel.oid
          where c.relkind = 'r' and c.relrowsecurity and c.relforcerowsecurity) = 5 as ok,
         (select string_agg(rel.name || ' ' || coalesce((select (relrowsecurity and relforcerowsecurity)::text
                                                          from pg_class where oid = rel.oid), 'not there'), ', ')
          from rel where rel.name <> 'glance_guesses_id_seq') as detail
  union all
  select 2, 'visitors (anon) hold no right on any of the five tables',
         not exists (select 1 from table_wide where grantee = 'anon' and name <> 'glance_guesses_id_seq')
           and not exists (select 1 from rel, pg_attribute a, unnest(coalesce(a.attacl, '{}')) r
                           where a.attrelid = rel.oid and split_part(r::text, '=', 1) = 'anon'),
         coalesce((select string_agg(name, ', ') from table_wide where grantee = 'anon' and name <> 'glance_guesses_id_seq'), 'none')
  union all
  select 3, 'members or the server hold a table-wide right on one of the five, or a role holds one on the guesses sequence (what this migration takes away)',
         exists (select 1 from table_wide
                 where (grantee in ('authenticated', 'service_role') and name <> 'glance_guesses_id_seq')
                    or name = 'glance_guesses_id_seq'),
         coalesce((select string_agg(name || ':' || grantee, ' ' order by name, grantee) from table_wide), 'none')
  union all
  select 4, 'every column the migration names is there',
         (select list from missing) is null,
         coalesce('missing: ' || (select list from missing), 'all there')
  union all
  select 5, 'SEE: rights on profiles today', null::boolean, (select rights from summary where name = 'profiles')
  union all
  select 6, 'SEE: rights on vouches today', null::boolean, (select rights from summary where name = 'vouches')
  union all
  select 7, 'SEE: rights on photos today', null::boolean, (select rights from summary where name = 'photos')
  union all
  select 8, 'SEE: rights on photo_tags today', null::boolean, (select rights from summary where name = 'photo_tags')
  union all
  select 9, 'SEE: rights on notifications today', null::boolean, (select rights from summary where name = 'notifications')
  union all
  select 10, 'SEE: rights on glance_guesses_id_seq today', null::boolean,
         (select rights from summary where name = 'glance_guesses_id_seq')
  union all
  select 11, 'KEEP: photographs', null::boolean,
         (select 'photographs=' || count(*) || ' not removed=' || count(*) filter (where deleted_at is null)
                 || ' clear=' || count(*) filter (where moderation_status = 'clear') from public.photos)
  union all
  select 12, 'KEEP: rows in the other four tables', null::boolean,
         'profiles=' || (select count(*) from public.profiles) || ' vouches=' || (select count(*) from public.vouches)
           || ' photo_tags=' || (select count(*) from public.photo_tags)
           || ' notifications=' || (select count(*) from public.notifications)
  union all
  select 13, 'KEEP: left untouched on purpose: temporary tables and rls_auto_enable', null::boolean,
         'temporary tables: ' || (select string_agg(role || '=' || has_database_privilege(role, current_database(), 'TEMP'), ' ' order by role)
                                  from unnest(array['anon', 'authenticated', 'service_role']) as role)
           || ' | rls_auto_enable: '
           || coalesce((select string_agg(coalesce(p.proacl::text, 'default rights'), ', ')
                        from pg_proc p where p.proname = 'rls_auto_enable'), 'not there')
) checks
order by n;
