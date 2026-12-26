-- Count a member's photographs by the hour and by the day (UPLOAD_HOUR_LIMIT and UPLOAD_DAY_LIMIT in packages/core/src/constants.ts).
--
-- WHY. The app is going to stop asking for a bot check with every photograph, and ask for one only from a member who adds
-- unusually many. The app runs on many servers at once, so only the database can keep that count.
--
-- WHAT CHANGES.
--   upload_claims                a new table: whose photograph, its upload key, and when. Nobody can read or change it through the
--                                API. A member's rows are cleared once they are a day old, when that member next adds a
--                                photograph, so one member never has more than 300. They go with the member's account.
--   take_upload_claim(uuid, uuid) counts one photograph, or refuses with code P4293: 100 in an hour, or 300 in a day, and no check
--                                passed since. It holds a lock for the member until the request is saved, so two requests at once
--                                wait for each other. The same key is counted once, however often it is sent. Nobody may call it.
--   claim_upload(uuid)           asks for that before a photograph is stored. For members who may add photographs, for themselves.
--   photo_takes_claim()          and its trigger photos_claim: a photograph sent straight to the database is counted as well. It
--                                runs after the row rules, so a photograph in another member's name is refused before it counts.
--   upload_check_passed(uuid)    starts a member's count again. For the server alone, once Cloudflare has said a person is there.
--
-- WHAT DOES NOT CHANGE. No photograph is changed or removed, and those added before this do not count. The burst of 40 in 10
-- minutes stays, and no check lifts it. No other table, row rule, right or function.
--
-- APPLY ORDER. After 20261226180000_tag_id_readable.sql. Run supabase/checks/20261227120000_upload_claims.pre.sql, then this file
-- in one go in the SQL editor, then supabase/checks/20261227120000_upload_claims.post.sql: every row ok, and the KEEP rows equal
-- the pre-check's. It fits the app before and after this phase. Apply it before the app is deployed: the new app needs it.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261227120000_upload_claims.down.sql.

create table if not exists public.upload_claims (
  member_id uuid not null references public.profiles (id) on delete cascade,
  upload_key uuid not null,
  claimed_at timestamptz not null default now(),
  primary key (member_id, upload_key)
);
alter table public.upload_claims enable row level security;
revoke all on table public.upload_claims from public, anon, authenticated, service_role;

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
  delete from public.upload_claims where member_id = p_member and claimed_at < now() - interval '1 day';
  if exists (select 1 from public.upload_claims where member_id = p_member and upload_key = p_upload_key) then
    return;
  end if;
  select count(*) filter (where claimed_at >= now() - interval '1 hour'), count(*) into v_hour, v_day
  from public.upload_claims
  where member_id = p_member;
  if v_hour >= 100 or v_day >= 300 then
    raise exception 'upload check needed' using errcode = 'P4293';
  end if;
  insert into public.upload_claims (member_id, upload_key) values (p_member, p_upload_key);
end;
$$;

create or replace function public.claim_upload(p_upload_key uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null or not (select public.is_vouched()) then
    raise exception 'only a member can add a photograph' using errcode = '42501';
  end if;
  if p_upload_key is null then
    raise exception 'claim_upload: a key is needed' using errcode = '22023';
  end if;
  perform public.take_upload_claim(v_member, p_upload_key);
end;
$$;

create or replace function public.photo_takes_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.take_upload_claim(new.uploader_id, coalesce(new.upload_key, new.id));
  return null;
end;
$$;

create or replace function public.upload_check_passed(p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-claims'), hashtext(p_member::text));
  delete from public.upload_claims where member_id = p_member;
end;
$$;

revoke all on function public.take_upload_claim(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.claim_upload(uuid) from public, anon, authenticated, service_role;
revoke all on function public.photo_takes_claim() from public, anon, authenticated, service_role;
revoke all on function public.upload_check_passed(uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_upload(uuid) to authenticated;
grant execute on function public.upload_check_passed(uuid) to service_role;

drop trigger if exists photos_claim on public.photos;
create trigger photos_claim
after insert on public.photos
for each row execute function public.photo_takes_claim();
