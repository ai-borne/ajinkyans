-- READ-ONLY pre-check for 20261230140000_admin_actions.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (something saved between the two runs changes them, so
-- apply soon after this).
-- If row 1 says false, the migration has probably been applied already: run the post-check instead.
with
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname not in ('admin_actions', 'admin_actions_id_seq')) as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname not in ('who_acts', 'note_photo_action', 'note_post_action', 'note_report_action', 'note_new_admin', 'note_vouching_switch', 'guard_admin_actions', 'forget_old_admin_actions')) as functions,
           (select md5(coalesce(string_agg(conrelid::regclass::text || conname || pg_get_constraintdef(oid), ';' order by conrelid::regclass::text collate "C", conname), ''))
            from pg_constraint where connamespace = 'public'::regnamespace and conrelid <> coalesce(to_regclass('public.admin_actions'), 0::regclass))
           || (select md5(coalesce(string_agg(polrelid::regclass::text || polname || polcmd::text || coalesce(pg_get_expr(polqual, polrelid), '-')
                     || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ';' order by polrelid::regclass::text collate "C", polname), ''))
            from pg_policy where polname not in ('admin_actions_select')) as rules,
           (select md5(coalesce(string_agg(tgrelid::regclass::text || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)), ';' order by (tgrelid::regclass::text || tgname) collate "C"), ''))
            from pg_trigger where not tgisinternal and tgname not in ('app_flags_admin_record', 'photo_reports_admin_record', 'photos_admin_record', 'posts_admin_record', 'profiles_admin_record', 'admin_actions_guard', 'admin_actions_guard_all')) as triggers
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regclass('public.admin_actions') is null
           and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('who_acts', 'note_photo_action', 'note_post_action', 'note_report_action', 'note_new_admin', 'note_vouching_switch', 'guard_admin_actions', 'forget_old_admin_actions'))
           and not exists (select 1 from pg_trigger where tgname in ('app_flags_admin_record', 'photo_reports_admin_record', 'photos_admin_record', 'posts_admin_record', 'profiles_admin_record', 'admin_actions_guard', 'admin_actions_guard_all')) as ok,
         'one table, eight functions, seven triggers' as detail
  union all
  select 2, 'you are signed in as a role that row security does not hold back, so every line can be written',
         (select rolsuper or rolbypassrls from pg_roles where rolname = current_user),
         current_user::text
  union all
  select 3, 'KEEP: admins, and whether vouching is on',
         null::boolean,
         (select 'admins=' || count(*) from public.profiles where role = 'admin') || ' vouching=' || public.vouching_enabled()
  union all
  select 4, 'KEEP: every right, function, rule and trigger that was there',
         null::boolean,
         (select 'rights ' || rights || ' functions ' || functions || ' rules ' || rules || ' triggers ' || triggers from shape)
) checks
order by n;
