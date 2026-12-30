-- Undo 20270106120000_close_old_tag_emails.sql. Not a migration: the Supabase CLI never applies this folder.
-- Only needed before rolling the app back to one that still sends tag emails the way used before. No notice or tag changes. The count of
-- emails whose tag was removed today starts again at none.
-- Safe to run twice.

alter table public.tag_pace add column if not exists day timestamptz, add column if not exists emails integer not null default 0;

create or replace function public.forget_tag_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with gone as (
    delete from public.notifications n
    where n.kind = 'photo_tag' and n.photo_id = old.photo_id and n.school_number = old.school_number
    returning n.actor_id, n.email_status, n.created_at
  )
  insert into public.tag_pace as pace (member_id, day, emails)
  -- A tagger whose own account is being deleted has no row to count in.
  select gone.actor_id, public.utc_day_start(), count(*)::integer
  from gone join public.profiles tagger on tagger.id = gone.actor_id
  where gone.email_status in ('pending', 'sent') and gone.created_at >= public.utc_day_start()
  group by gone.actor_id
  on conflict (member_id) do update set
    emails = case when pace.day = excluded.day then pace.emails else 0 end + excluded.emails,
    day = excluded.day;
  return null;
end;
$$;

create or replace function public.tag_email_candidates(p_photo_id uuid, p_tagger uuid)
returns table (
  notification_id uuid,
  to_email text,
  school_number text,
  photo_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, u.email::text, n.school_number, n.photo_id
  from public.notifications n
  join auth.users u on u.id = n.user_id
  join public.profiles p on p.id = n.user_id
  where n.photo_id = p_photo_id
    and n.actor_id = p_tagger
    and n.kind = 'photo_tag'
    and n.email_status = 'pending'
    and (p.status = 'vouched' or not public.vouching_enabled())
    and not exists (
      select 1 from public.member_blocks b
      where b.blocker_id = n.user_id
        and b.blocked_id = n.actor_id
    );
$$;

create or replace function public.tag_emails_sent_today(p_tagger uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select count(*)::integer
    from public.notifications
    where actor_id = p_tagger
      and kind = 'photo_tag'
      and email_status = 'sent'
      and created_at >= public.utc_day_start()
  ) + coalesce((select t.emails from public.tag_pace t where t.member_id = p_tagger and t.day = public.utc_day_start()), 0);
$$;

create or replace function public.complete_tag_email(notification_id uuid, p_tagger uuid, status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if status not in ('sent', 'skipped', 'failed') then
    raise exception 'invalid email status';
  end if;
  update public.notifications
  set email_status = status
  where id = notification_id
    and actor_id = p_tagger
    and kind = 'photo_tag'
    and email_status = 'pending';
end;
$$;

revoke all on function public.tag_email_candidates(uuid, uuid) from public, anon, authenticated;
grant execute on function public.tag_email_candidates(uuid, uuid) to service_role;
revoke all on function public.tag_emails_sent_today(uuid) from public, anon, authenticated;
grant execute on function public.tag_emails_sent_today(uuid) to service_role;
revoke all on function public.complete_tag_email(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.complete_tag_email(uuid, uuid, text) to service_role;

notify pgrst, 'reload schema';
