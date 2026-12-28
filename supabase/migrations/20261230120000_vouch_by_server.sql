-- A vouch is written by the server (1 of 2: the new way is added).
--
-- WHAT CHANGES.
--   vouch_by_server(uuid, uuid, text)   new: writes the vouch of one member for another, with the hashed address, and opens the archive
--                                       to them. For the server alone, which has checked the session and that a person is there. It holds
--                                       every rule vouch_for holds, in the same words.
--
-- WHAT DOES NOT CHANGE. No row, table, right, row rule or other function. vouch_for stays until 20261231120000_close_vouch_for.sql, so
-- the app that is live keeps working.
--
-- APPLY ORDER. After 20261229120000_photo_erasure.sql. Run supabase/checks/20261230120000_vouch_by_server.pre.sql, then this file in
-- one go in the SQL editor, then supabase/checks/20261230120000_vouch_by_server.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Apply it before the app is deployed: the new app asks for it. The app before it does not notice.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261230120000_vouch_by_server.down.sql.

create or replace function public.vouch_by_server(p_voucher uuid, p_subject uuid, p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number text;
  v_status public.profile_status;
begin
  if p_subject = p_voucher then
    raise exception 'you cannot vouch for yourself';
  end if;
  if p_ip_hash is null or char_length(p_ip_hash) < 32 then
    raise exception 'invalid ip hash';
  end if;
  if not exists (select 1 from public.profiles where id = p_voucher and status = 'vouched') then
    raise exception 'only a vouched alumnus can vouch';
  end if;

  select school_number, status into v_number, v_status from public.profiles where id = p_subject;
  if v_number is null then
    raise exception 'profile not found';
  end if;
  if v_status = 'vouched' then
    raise exception 'already vouched';
  end if;

  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values (p_subject, p_voucher, v_number, p_ip_hash);

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'vouched' where id = p_subject and status = 'pending';
end;
$$;
revoke all on function public.vouch_by_server(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.vouch_by_server(uuid, uuid, text) to service_role;
