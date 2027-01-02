-- Every try to add a photograph counts, an account that is being deleted gets no new ones, and the server can ask which photographs have
-- no record.
--
-- WHAT CHANGES.
--   upload_claims.times          new column: how often a photograph was sent under this key in the last day. The limits (UPLOAD_HOUR_LIMIT
--                                and UPLOAD_DAY_LIMIT in packages/core/src/constants.ts) now count tries, not keys, so each upload that
--                                stores files counts, whatever became of the photograph that had its key. A key sent again counts at the
--                                time of its latest try.
--   take_upload_claim()          counts that way, and refuses a member who is leaving with code P4032.
--   photo_takes_claim()          a photograph that was claimed before it was stored is not counted a second time when it is saved.
--   leaving_members              new table: who has begun to delete their account, and when they last asked. No right for anybody. It goes
--                                with the profile.
--   start_leaving()              new, for members, about themselves. Each round of a deletion asks it before it lists the member's files.
--                                It holds the lock that a photograph takes while it is saved, so none can slip in behind the list.
--   is_leaving()                 new: for 15 minutes after the last round (LEAVING_MINUTES), so a deletion that was left unfinished lets
--                                the member add again by itself. Nobody may call it.
--   photos_without_record()      new, for the server alone: which of these photographs, at most 1000, have no row at all. A removed or held
--                                photograph has one. The daily tidy-up asks it before it touches a file.
--
-- WHAT DOES NOT CHANGE. No photograph, name, limit or other right. A check that was passed still starts a member's count again.
--
-- APPLY ORDER. After 20270105120000_daily_limits.sql and BEFORE the new app, although its date is later than that of
-- 20270106120000_close_old_tag_emails.sql, which waits until the app is out; it does not need that one. Run
-- supabase/checks/20270107120000_uploads_and_leaving.pre.sql, then this file in the SQL editor, then
-- supabase/checks/20270107120000_uploads_and_leaving.post.sql: every row ok, and the KEEP rows equal the pre-check's. The app before it
-- goes on working. Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20270107120000_uploads_and_leaving.down.sql.

alter table public.upload_claims add column if not exists times integer not null default 1;

create table if not exists public.leaving_members (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  since timestamptz not null default now()
);
alter table public.leaving_members enable row level security;
revoke all on table public.leaving_members from public, anon, authenticated, service_role;

create or replace function public.is_leaving(p_member uuid)
returns boolean
language sql
volatile
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.leaving_members where member_id = p_member and since > now() - interval '15 minutes');
$$;

create or replace function public.start_leaving()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null then
    raise exception 'only a member can leave' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-claims'), hashtext(v_member::text));
  insert into public.leaving_members (member_id, since) values (v_member, clock_timestamp())
  on conflict (member_id) do update set since = excluded.since;
end;
$$;

create or replace function public.take_upload_claim(p_member uuid, p_upload_key uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hour integer;
  v_day integer;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-claims'), hashtext(p_member::text));
  if public.is_leaving(p_member) then
    raise exception 'this account is being deleted' using errcode = 'P4032';
  end if;
  delete from public.upload_claims where member_id = p_member and claimed_at < now() - interval '1 day';
  select coalesce(sum(times) filter (where claimed_at >= now() - interval '1 hour'), 0), coalesce(sum(times), 0) into v_hour, v_day
  from public.upload_claims
  where member_id = p_member;
  if v_hour >= 100 or v_day >= 300 then
    raise exception 'upload check needed' using errcode = 'P4293';
  end if;
  insert into public.upload_claims as c (member_id, upload_key) values (p_member, p_upload_key)
  on conflict (member_id, upload_key) do update set times = c.times + 1, claimed_at = excluded.claimed_at;
end;
$$;

create or replace function public.photo_takes_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key uuid := coalesce(new.upload_key, new.id);
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-claims'), hashtext(new.uploader_id::text));
  if public.is_leaving(new.uploader_id)
     or not exists (select 1 from public.upload_claims where member_id = new.uploader_id and upload_key = v_key) then
    perform public.take_upload_claim(new.uploader_id, v_key);
  end if;
  return null;
end;
$$;

create or replace function public.photos_without_record(p_ids uuid[])
returns table (id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_ids is null or cardinality(p_ids) > 1000 then
    raise exception 'photos_without_record: at most 1000 at a time' using errcode = '22023';
  end if;
  return query
    select distinct asked.id from unnest(p_ids) as asked (id)
    where asked.id is not null and not exists (select 1 from public.photos p where p.id = asked.id);
end;
$$;

revoke all on function public.is_leaving(uuid) from public, anon, authenticated, service_role;
revoke all on function public.start_leaving() from public, anon, authenticated, service_role;
revoke all on function public.take_upload_claim(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.photo_takes_claim() from public, anon, authenticated, service_role;
revoke all on function public.photos_without_record(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.start_leaving() to authenticated;
grant execute on function public.photos_without_record(uuid[]) to service_role;
