-- Undo 20261227180000_clean_text.sql. Not a migration: the Supabase CLI never applies this folder.
-- The app works with or without it, so it may stay as it is. Text that was tidied stays tidied, and no name is changed.
-- Safe to run twice.

alter table public.profiles drop constraint if exists profiles_username_letters;
drop trigger if exists photo_reports_clean_text on public.photo_reports;
drop trigger if exists profiles_clean_text on public.profiles;
drop trigger if exists posts_clean_text on public.posts;
drop function if exists public.clean_member_text();
drop function if exists public.clean_text(text);
