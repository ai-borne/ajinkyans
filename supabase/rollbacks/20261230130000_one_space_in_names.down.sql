-- Undo 20261230130000_one_space_in_names.sql. Not a migration: the Supabase CLI never applies this folder.
-- The app works with or without it, so it may stay as it is. No saved name changes.
-- Safe to run twice.

alter table public.profiles drop constraint if exists profiles_username_one_space;
drop trigger if exists profiles_one_space on public.profiles;
drop function if exists public.one_space_in_name();
