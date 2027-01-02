-- Undo 20270107120000_uploads_and_leaving.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first, then run this. LOST: how often one key was sent (each key counts once again), and who has begun to leave. No
-- photograph changes. Safe to run twice.

drop function if exists public.photos_without_record(uuid[]);
drop function if exists public.start_leaving();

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

drop function if exists public.is_leaving(uuid);
drop table if exists public.leaving_members;
alter table public.upload_claims drop column if exists times;
