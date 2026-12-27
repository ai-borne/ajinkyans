-- READ-ONLY pre-check for 20261228120000_sign_in_links.sql. Run it in the Supabase SQL editor BEFORE applying. It only reads.
-- Every row with a true/false "ok" must say true; if any says false, stop and tell Claude before applying.
-- Keep the KEEP rows: the post-check prints the same rows, and they must match (someone who signs up between the two runs changes them,
-- so apply soon after this).
-- If rows 1 and 2 say false, the migration has probably been applied already: run the post-check instead.
with
  mine (fn) as (values ('public.ask_sign_in_link(text)'), ('public.guard_sign_in_link()')),
  on_sign_ins as (
    select coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), 'none') as triggers
    from pg_trigger where tgrelid = 'auth.identities'::regclass and not tgisinternal
  ),
  sign_ins as (
    select coalesce((select string_agg(provider || '=' || n, ' ' order by provider)
                     from (select provider, count(*) as n from auth.identities group by provider) by_provider), 'none') as by_provider,
           (select count(*) from (select user_id from auth.identities group by user_id having count(*) > 1) two) as with_two,
           (select count(*) from public.profiles p where not exists (select 1 from auth.identities i where i.user_id = p.id)) as with_none
  ),
  shape as (
    select (select md5(coalesce(string_agg(c.relname || coalesce(c.relacl::text, '-') || c.relrowsecurity::text
                     || coalesce((select string_agg(a.attname || a.attacl::text, ',' order by a.attname)
                                  from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null), ''),
                     ';' order by c.relname collate "C"), ''))
            from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p') and c.relname <> 'sign_in_links') as rights,
           (select md5(coalesce(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || coalesce(p.proacl::text, '-'), ';' order by p.oid::regprocedure::text collate "C"), ''))
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.oid not in (select to_regprocedure(fn) from mine where to_regprocedure(fn) is not null)) as functions
  )
select * from (
  select 1 as n, 'nothing of this change is there yet' as "check",
         to_regclass('public.sign_in_links') is null and not exists (select 1 from mine where to_regprocedure(fn) is not null) as ok,
         coalesce((select string_agg(fn, ', ') from mine where to_regprocedure(fn) is not null), 'none of its functions') as detail
  union all
  select 2, 'there is no trigger on the ways to sign in that the repository does not know',
         (select triggers = 'none' from on_sign_ins), (select triggers from on_sign_ins)
  union all
  select 3, 'you are signed in as a role that may read the ways to sign in and put a trigger on them',
         has_table_privilege(current_user, 'auth.identities', 'select') and has_table_privilege(current_user, 'auth.identities', 'trigger'),
         current_user::text
  union all
  select 4, 'row security does not hold that role back, so the guard will see every account',
         (select rolsuper or rolbypassrls from pg_roles where rolname = current_user), current_user::text
  union all
  select 5, 'a way to sign in names its account and its provider as this change expects',
         (select count(*) from pg_attribute
          where attrelid = 'auth.identities'::regclass and (attname, atttypid) in (('user_id', 'uuid'::regtype), ('provider', 'text'::regtype))) = 2,
         'user_id uuid, provider text'
  union all
  select 6, 'KEEP: ways to sign in, by provider', null::boolean, (select by_provider from sign_ins)
  union all
  select 7, 'KEEP: accounts with more than one way to sign in, and members with none', null,
         (select 'more than one=' || with_two || ' none=' || with_none from sign_ins)
  union all
  select 8, 'KEEP: every right and function that was there', null, (select 'rights ' || rights || ' functions ' || functions from shape)
) checks
order by n;
