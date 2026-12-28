-- Undo 20261231120000_close_vouch_for.sql. Not a migration: the Supabase CLI never applies this folder.
-- Only needed before rolling the app back to one that still calls vouch_for. The function is the one from
-- 20261218230000_harden_definer_search_path.sql, with the rights it had. No vouch changes.
-- Safe to run twice.

create or replace function public.vouch_for(subject uuid, ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject_number text;
  subject_status public.profile_status;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if subject = auth.uid() then
    raise exception 'you cannot vouch for yourself';
  end if;
  if ip_hash is null or char_length(ip_hash) < 32 then
    raise exception 'invalid ip hash';
  end if;
  if not exists (
    select 1 from public.profiles where id = auth.uid() and status = 'vouched'
  ) then
    raise exception 'only a vouched alumnus can vouch';
  end if;

  select school_number, status into subject_number, subject_status
  from public.profiles where id = subject;
  if subject_number is null then
    raise exception 'profile not found';
  end if;
  if subject_status = 'vouched' then
    raise exception 'already vouched';
  end if;

  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash)
  values (subject, auth.uid(), subject_number, ip_hash);

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'vouched' where id = subject and status = 'pending';
end;
$$;
revoke all on function public.vouch_for(uuid, text) from public, anon;
grant execute on function public.vouch_for(uuid, text) to authenticated, service_role;
