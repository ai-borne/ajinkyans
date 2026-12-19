-- Undo 20261219200000_block_tag_email.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first, to the version whose tag route calls these functions with the member's own session.
-- It drops the three server-only tag email functions and puts all four functions back exactly as
-- 20261218230000_harden_definer_search_path.sql wrote them (block-tag-email.test.ts checks the text matches), with the
-- grants 20261206120400_rls.sql gave them. No row is changed: a tag notice the fix wrote as 'skipped' stays skipped, so
-- undoing never sends an email for a tag made while the member had blocked the tagger. Run it in one go in the SQL
-- editor. Safe to run twice.

drop function if exists public.tag_email_candidates(uuid, uuid);
drop function if exists public.tag_emails_sent_today(uuid);
drop function if exists public.complete_tag_email(uuid, uuid, text);

create or replace function public.notify_photo_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, photo_id, school_number, actor_id, email_status)
  select p.id, 'photo_tag', new.photo_id, new.school_number, new.created_by, 'pending'
  from public.profiles p
  where p.school_number = new.school_number
    and p.id <> new.created_by;
  return new;
end;
$$;

create or replace function public.tag_email_candidates(p_photo_id uuid)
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
  where n.photo_id = p_photo_id
    and n.actor_id = auth.uid()
    and n.kind = 'photo_tag'
    and n.email_status = 'pending';
$$;

create or replace function public.tag_emails_sent_today()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.notifications
  where actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= public.utc_day_start();
$$;

create or replace function public.complete_tag_email(notification_id uuid, status text)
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
    and actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'pending';
end;
$$;

revoke all on function public.tag_email_candidates(uuid) from public, anon;
revoke all on function public.tag_emails_sent_today() from public, anon;
revoke all on function public.complete_tag_email(uuid, text) from public, anon;
grant execute on function public.tag_email_candidates(uuid) to authenticated;
grant execute on function public.tag_emails_sent_today() to authenticated;
grant execute on function public.complete_tag_email(uuid, text) to authenticated;
