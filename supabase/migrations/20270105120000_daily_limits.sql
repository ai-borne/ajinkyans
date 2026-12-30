-- What a member may do in a day, their choice about tag emails, and names that are told apart.
-- SRP: one change, applied or undone as one unit: the daily counts, and everything that asks them or is asked beside them.
--
-- WHAT CHANGES.
--   daily_counts              new table: for each member, how many tag emails they caused, how many they got, and how many members they
--                             vouched for, on the latest day there was any (UTC). No right for anybody. It goes with the profile.
--   used_today(), count_today()   new: read and add to a count. Nobody may call them; the functions below do.
--   notification_choices      new table: which notices a member wants outside the bell. tag_email is the first; another kind gets a column
--                             of its own beside it. No right for anybody. It goes with the profile.
--   my_notification_choices(), choose_notifications()   new, for members: read and save one's own choice. They take no member's id.
--   wants_tag_email()         new: on, until the member says otherwise. Nobody may call it.
--   claim_tag_emails()        new, for the server alone: which tag emails of one photograph are to be sent now. It marks and counts them in
--                             the same step, under one lock, so each is handed out once. Only for a photograph that is clear and not
--                             removed; until then its tags wait. At most 20 a day for the one who tags and 5 for the one who is tagged,
--                             from everybody together, on the day the email goes. What is left out stays in the bell.
--   tag_emails_failed()       new, for the server alone: notes the ones the email service did not take. They stay counted.
--   vouch_by_server()         at most 5 vouches a day for each member, and only 7 days after being confirmed oneself; an admin at once.
--   guard_name(), profiles_own_name   new trigger, before a name is added or changed: a name that differs from another member's only by dots,
--                             hyphens, spaces or capitals is taken, and the words for the archive and its admins are for admins.
--   profiles_name_key_idx     new index, so that looking for such a name does not read every profile.
--   utc_day_start()           a fixed, empty search path.
-- WHAT DOES NOT CHANGE. No row. No saved name: a member keeps the one they have, and saves the rest of their profile as before. The three
-- functions the app that is live sends tag emails with stay until 20270106120000_close_old_tag_emails.sql.
--
-- APPLY ORDER. After 20270104120000_remove_tags.sql and BEFORE the new app. Run supabase/checks/20270105120000_daily_limits.pre.sql, then
-- this file in the SQL editor, then supabase/checks/20270105120000_daily_limits.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20270105120000_daily_limits.down.sql.

alter function public.utc_day_start() set search_path = '';

create table if not exists public.daily_counts (
  member_id uuid not null references public.profiles (id) on delete cascade,
  what text not null,
  day date not null,
  used integer not null,
  primary key (member_id, what),
  constraint daily_counts_what check (what in ('tag_email_sent', 'tag_email_received', 'vouch'))
);
alter table public.daily_counts enable row level security;
revoke all on table public.daily_counts from public, anon, authenticated, service_role;

create table if not exists public.notification_choices (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  tag_email boolean not null
);
alter table public.notification_choices enable row level security;
revoke all on table public.notification_choices from public, anon, authenticated, service_role;

-- The day is read from the clock at the moment of asking: a request that waited for a lock may have begun the day before.
create or replace function public.used_today(p_member uuid, p_what text)
returns integer
language sql
volatile
security invoker
set search_path = ''
as $$
  select coalesce((
    select c.used from public.daily_counts c
    where c.member_id = p_member and c.what = p_what and c.day >= (clock_timestamp() at time zone 'utc')::date
  ), 0);
$$;
revoke all on function public.used_today(uuid, text) from public, anon, authenticated, service_role;

-- Two at once for the same member wait for each other on the row, until the first is saved.
create or replace function public.count_today(p_member uuid, p_what text)
returns integer
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into public.daily_counts as c (member_id, what, day, used)
  values (p_member, p_what, (clock_timestamp() at time zone 'utc')::date, 1)
  on conflict (member_id, what) do update set
    used = case when excluded.day > c.day then 1 else c.used + 1 end,
    day = greatest(c.day, excluded.day)
  returning c.used;
$$;
revoke all on function public.count_today(uuid, text) from public, anon, authenticated, service_role;

create or replace function public.wants_tag_email(p_member uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select c.tag_email from public.notification_choices c where c.member_id = p_member), true);
$$;
revoke all on function public.wants_tag_email(uuid) from public, anon, authenticated, service_role;

create or replace function public.my_notification_choices()
returns table (tag_email boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select public.wants_tag_email((select auth.uid()));
$$;
revoke all on function public.my_notification_choices() from public, anon, authenticated, service_role;
grant execute on function public.my_notification_choices() to authenticated;

create or replace function public.choose_notifications(p_tag_email boolean)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.notification_choices as c (member_id, tag_email) values ((select auth.uid()), p_tag_email)
  on conflict (member_id) do update set tag_email = excluded.tag_email;
$$;
revoke all on function public.choose_notifications(boolean) from public, anon, authenticated, service_role;
grant execute on function public.choose_notifications(boolean) to authenticated;

create or replace function public.claim_tag_emails(p_photo_id uuid)
returns table (notification_id uuid, to_email text, tagger_name text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_notice record;
  v_goes boolean;
begin
  -- One lock for them all: an email counts for two members, and locks taken in two orders would wait for each other for ever.
  perform pg_advisory_xact_lock(hashtext('ajinkyans-tag-emails'));
  if not exists (select 1 from public.photos p where p.id = p_photo_id and p.moderation_status = 'clear' and p.deleted_at is null) then
    return;
  end if;
  for v_notice in
    select n.id, n.user_id, n.actor_id, u.email::text as email, tagger.username as tagger,
      u.email <> ''
        and (tagged.status = 'vouched' or not public.vouching_enabled())
        and public.wants_tag_email(n.user_id)
        and not exists (select 1 from public.member_blocks b where b.blocker_id = n.user_id and b.blocked_id = n.actor_id) as wanted
    from public.notifications n
    join public.profiles tagged on tagged.id = n.user_id
    join public.profiles tagger on tagger.id = n.actor_id
    join auth.users u on u.id = n.user_id
    where n.photo_id = p_photo_id and n.kind = 'photo_tag' and n.email_status = 'pending'
    order by n.created_at, n.id
    for update of n
  loop
    v_goes := coalesce(v_notice.wanted, false)
      and public.used_today(v_notice.actor_id, 'tag_email_sent') < 20
      and public.used_today(v_notice.user_id, 'tag_email_received') < 5;
    update public.notifications set email_status = case when v_goes then 'sent' else 'skipped' end where id = v_notice.id;
    if v_goes then
      perform public.count_today(v_notice.actor_id, 'tag_email_sent'), public.count_today(v_notice.user_id, 'tag_email_received');
      notification_id := v_notice.id;
      to_email := v_notice.email;
      tagger_name := v_notice.tagger;
      return next;
    end if;
  end loop;
end;
$$;
revoke all on function public.claim_tag_emails(uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_tag_emails(uuid) to service_role;

create or replace function public.tag_emails_failed(p_ids uuid[])
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.notifications set email_status = 'failed' where id = any (p_ids) and kind = 'photo_tag' and email_status = 'sent';
$$;
revoke all on function public.tag_emails_failed(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.tag_emails_failed(uuid[]) to service_role;

create or replace function public.vouch_by_server(p_voucher uuid, p_subject uuid, p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number text;
  v_status public.profile_status;
  v_role public.profile_role;
begin
  if p_subject = p_voucher then
    raise exception 'you cannot vouch for yourself';
  end if;
  if p_ip_hash is null or char_length(p_ip_hash) < 32 then
    raise exception 'invalid ip hash';
  end if;
  select role into v_role from public.profiles where id = p_voucher and status = 'vouched';
  if v_role is null then
    raise exception 'only a vouched alumnus can vouch';
  end if;

  select school_number, status into v_number, v_status from public.profiles where id = p_subject;
  if v_number is null then
    raise exception 'profile not found';
  end if;
  if v_status = 'vouched' then
    raise exception 'already vouched';
  end if;
  -- A member is confirmed by the vouch they got, so that says since when.
  if v_role <> 'admin' and not exists (
    select 1 from public.vouches v where v.subject_id = p_voucher and v.created_at <= now() - interval '7 days'
  ) then
    raise exception 'too soon to vouch';
  end if;
  if public.count_today(p_voucher, 'vouch') > 5 then
    raise exception 'too many vouches today';
  end if;

  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values (p_subject, p_voucher, v_number, p_ip_hash);

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'vouched' where id = p_subject and status = 'pending';
end;
$$;

create index if not exists profiles_name_key_idx on public.profiles (lower(translate(username, ' .-', '')));

create or replace function public.guard_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key constant text := lower(translate(new.username, ' .-', ''));
  v_kept constant text := '(ajinkyans|admin|founder|moderator|support)';
begin
  if tg_op = 'UPDATE' then
    if new.username = old.username then
      return new;
    end if;
  end if;
  if new.role <> 'admin' and (lower(new.username) ~ ('(^|[^a-z])' || v_kept || '([^a-z]|$)') or v_key ~ ('^' || v_kept || '$')) then
    raise exception 'this username is kept for admins' using errcode = 'P4031';
  end if;
  -- Two who ask for the same name at once wait for each other, and the second then sees the first.
  perform pg_advisory_xact_lock(hashtext('ajinkyans-names'), hashtext(v_key));
  if exists (select 1 from public.profiles p where lower(translate(p.username, ' .-', '')) = v_key and p.id <> new.id) then
    raise unique_violation using message = 'this username is taken';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_name() from public, anon, authenticated, service_role;
drop trigger if exists profiles_own_name on public.profiles;
create trigger profiles_own_name
before insert or update of username on public.profiles
for each row execute function public.guard_name();

-- The Data API has to know the new functions at once.
notify pgrst, 'reload schema';
