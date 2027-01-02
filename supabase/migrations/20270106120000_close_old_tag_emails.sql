-- Tag emails are sent through claim_tag_emails() alone: the way used before is taken away.
--
-- WHAT CHANGES.
--   tag_email_candidates(uuid, uuid), tag_emails_sent_today(uuid), complete_tag_email(uuid, uuid, text)   dropped. The app uses
--                             claim_tag_emails() and tag_emails_failed() (20270105120000_daily_limits.sql).
--   forget_tag_notice()       a removed tag still takes its notice with it, and an email that has not left. It no longer keeps a count
--                             of emails: daily_counts has one, which a removed tag does not change.
--   tag_pace.day, tag_pace.emails   dropped with that count.
-- WHAT DOES NOT CHANGE. No notice, tag, right, row rule or other function.
--
-- APPLY ORDER. LAST, once the app that uses claim_tag_emails() is deployed. Run supabase/checks/20270106120000_close_old_tag_emails.pre.sql,
-- then this file in the SQL editor, then supabase/checks/20270106120000_close_old_tag_emails.post.sql: every row ok, and the KEEP rows
-- equal the pre-check's.
-- Safe to run twice. Undo: supabase/rollbacks/20270106120000_close_old_tag_emails.down.sql.

drop function if exists public.tag_email_candidates(uuid, uuid);
drop function if exists public.tag_emails_sent_today(uuid);
drop function if exists public.complete_tag_email(uuid, uuid, text);

create or replace function public.forget_tag_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n where n.kind = 'photo_tag' and n.photo_id = old.photo_id and n.school_number = old.school_number;
  return null;
end;
$$;

alter table public.tag_pace drop column if exists day, drop column if exists emails;

notify pgrst, 'reload schema';
