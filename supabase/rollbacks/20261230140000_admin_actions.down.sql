-- Undo 20261230140000_admin_actions.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back FIRST. The whole record is LOST with the table: save what the query in docs/runbooks/admin-actions.md shows before
-- running this, somewhere private.
-- Safe to run twice.

drop trigger if exists app_flags_admin_record on public.app_flags;
drop trigger if exists profiles_admin_record on public.profiles;
drop trigger if exists photo_reports_admin_record on public.photo_reports;
drop trigger if exists posts_admin_record on public.posts;
drop trigger if exists photos_admin_record on public.photos;
drop function if exists public.forget_old_admin_actions();
drop table if exists public.admin_actions;
drop function if exists public.guard_admin_actions();
drop function if exists public.note_vouching_switch();
drop function if exists public.note_new_admin();
drop function if exists public.note_report_action();
drop function if exists public.note_post_action();
drop function if exists public.note_photo_action();
drop function if exists public.who_acts();
