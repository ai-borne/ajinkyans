-- READ-ONLY pre-check for 20261227120000_upload_claims.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (a photograph added between the two runs changes
-- them, so apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  mine (fn) as (
    values ('public.take_upload_claim(uuid,uuid)'), ('public.claim_upload(uuid)'), ('public.photo_takes_claim()'), ('public.upload_check_passed(uuid)')
  ),
  busiest as (
    select coalesce(max(hour), 0) as hour, coalesce(max(day), 0) as day from (
      select count(*) over (partition by uploader_id order by created_at range between interval '1 hour' preceding and current row) as hour,
             count(*) over (partition by uploader_id order by created_at range between interval '1 day' preceding and current row) as day
      from public.photos
    ) running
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
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'upload_claims') as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.oid not in (select to_regprocedure(fn) from mine where to_regprocedure(fn) is not null)) as functions
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regclass('public.upload_claims') is null and not exists (select 1 from mine where to_regprocedure(fn) is not null) as ok,
         coalesce((select string_agg(fn, ', ') from mine where to_regprocedure(fn) is not null), 'none of its functions') as detail
  union all
  select 2, 'the triggers on photographs are the ones the repository knows, and they are on',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photos'::regclass and not tgisinternal)
           = 'photos_burst O, photos_guard_release O, photos_join_post O, photos_leave_post O, photos_touch_updated_at O, photos_upload_key_immutable O, photos_year O',
         (select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none')
          from pg_trigger where tgrelid = 'public.photos'::regclass and not tgisinternal)
  union all
  select 3, 'one member cannot save two photographs under one upload key, removed ones included, so a key can stand for a photograph',
         exists (select 1 from pg_index i where i.indexrelid = to_regclass('public.photos_uploader_upload_key_key')
                 and i.indisunique and i.indisvalid and pg_get_expr(i.indpred, i.indrelid) = '(upload_key IS NOT NULL)'),
         coalesce(pg_get_indexdef(to_regclass('public.photos_uploader_upload_key_key')), 'not there')
  union all
  select 4, 'you are signed in as a role that row security does not hold back, so the count will see every row',
         (select rolsuper or rolbypassrls from pg_roles where rolname = current_user),
         current_user::text
  union all
  select 5, 'KEEP: the most photographs one member ever added within an hour and within a day (the limits are 100 and 300)', null::boolean,
         (select 'hour=' || hour || ' day=' || day from busiest)
  union all
  select 6, 'KEEP: photographs', null,
         (select 'all=' || count(*) || ' newest=' || coalesce(max(created_at)::text, 'none') from public.photos)
  union all
  select 7, 'KEEP: every row rule and table rule on photographs, and every right and function that was there', null,
         (select 'row rules ' || row_rules || ' table rules ' || table_rules || ' rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
