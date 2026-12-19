-- Between Phases 8 and 9 of docs/plans/social-redesign.md: no tag email goes to a member who has blocked the tagger, and
-- the tag email work moves to the server, so no member's session can see who is emailed or who has blocked them.
-- SRP: one change, applied or undone as one unit, because the picker that respects blocks must arrive together with the
-- rule that only the server may ask it; splitting it would let a member read from the list who has blocked them.
--
-- WHY. Phase 8's block hides a blocked member's notices in the blocker's bell, but the tag email was still picked for
-- sending. Sunil's decisions: no tag email to anyone who has blocked the tagger (admins are not exempt), and the tag
-- email functions are the server's alone.
--
-- WHAT CHANGES.
--   notify_photo_tag      still writes the tag notice for the member tagged (the bell hides it while they block the
--                         tagger, as Phase 8 made it), but with email status 'skipped' instead of 'pending' when that
--                         member has blocked the tagger, so no email is ever sent for it.
--   tag_email_candidates(p_photo_id, p_tagger)  replaces tag_email_candidates(p_photo_id). Lists the tagger's waiting tag
--                         emails on the photograph, leaving out every member who has blocked the tagger, so a block made
--                         between the tag and the send stops the email too.
--   tag_emails_sent_today(p_tagger)  replaces tag_emails_sent_today(). Same count, for the tagger named.
--   complete_tag_email(notification_id, p_tagger, status)  replaces complete_tag_email(notification_id, status). Same
--                         rule: only the tagger's own waiting tag notice, only sent, skipped or failed.
--   The three new ones run only for the service role (the app's server-only client), which names the tagger it checked
--   from the session. Signed-in members and visitors cannot run them; the old versions are dropped.
--
-- WHAT DOES NOT CHANGE. No row is read or written by applying this. The daily limit, the bell and every other function
-- are as they were. A tagger who has blocked the member they tag still lets the email go.
--
-- APPLY ORDER. Run supabase/checks/20261219200000_block_tag_email.pre.sql, this file in one go in the SQL editor, the
-- post-check, then merge and deploy the app that calls the new versions. Until that app is live, tags still save and
-- notices still reach the bell, but no tag email goes. Safe to run twice.
-- Undo: roll the app back first, then supabase/rollbacks/20261219200000_block_tag_email.down.sql.

create or replace function public.notify_photo_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, photo_id, school_number, actor_id, email_status)
  select p.id, 'photo_tag', new.photo_id, new.school_number, new.created_by,
    case when exists (
      select 1 from public.member_blocks b
      where b.blocker_id = p.id
        and b.blocked_id = new.created_by
    ) then 'skipped' else 'pending' end
  from public.profiles p
  where p.school_number = new.school_number
    and p.id <> new.created_by;
  return new;
end;
$$;

drop function if exists public.tag_email_candidates(uuid);
drop function if exists public.tag_emails_sent_today();
drop function if exists public.complete_tag_email(uuid, text);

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
  where n.photo_id = p_photo_id
    and n.actor_id = p_tagger
    and n.kind = 'photo_tag'
    and n.email_status = 'pending'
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
  select count(*)::integer
  from public.notifications
  where actor_id = p_tagger
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= public.utc_day_start();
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
revoke all on function public.tag_emails_sent_today(uuid) from public, anon, authenticated;
revoke all on function public.complete_tag_email(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tag_email_candidates(uuid, uuid) to service_role;
grant execute on function public.tag_emails_sent_today(uuid) to service_role;
grant execute on function public.complete_tag_email(uuid, uuid, text) to service_role;
