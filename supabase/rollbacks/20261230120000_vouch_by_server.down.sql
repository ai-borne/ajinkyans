-- Undo 20261230120000_vouch_by_server.sql. Not a migration: the Supabase CLI never applies this folder.
-- Undo 20261231120000_close_vouch_for.sql first if it was applied, then roll the app back, then run this. No vouch changes.
-- Safe to run twice.

drop function if exists public.vouch_by_server(uuid, uuid, text);
