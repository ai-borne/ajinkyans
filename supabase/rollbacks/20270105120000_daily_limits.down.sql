-- Undo 20270105120000_daily_limits.sql. Not a migration: the Supabase CLI never applies this folder.
-- Undo 20270106120000_close_old_tag_emails.sql first, if it was applied, then roll the app back, then run this. LOST: the counts of the
-- present day, and who switched the tag emails off (they are on again for everybody). No name, vouch, tag or notice changes.
-- Safe to run twice.

drop trigger if exists profiles_own_name on public.profiles;
drop function if exists public.guard_name();
drop index if exists public.profiles_name_key_idx;
drop function if exists public.claim_tag_emails(uuid);
drop function if exists public.tag_emails_failed(uuid[]);
drop function if exists public.choose_notifications(boolean);
drop function if exists public.my_notification_choices();
drop function if exists public.wants_tag_email(uuid);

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

drop function if exists public.count_today(uuid, text);
drop function if exists public.used_today(uuid, text);
drop table if exists public.notification_choices;
drop table if exists public.daily_counts;
alter function public.utc_day_start() reset search_path;

notify pgrst, 'reload schema';
