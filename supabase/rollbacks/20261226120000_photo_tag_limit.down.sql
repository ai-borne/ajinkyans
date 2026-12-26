-- Undo 20261226120000_photo_tag_limit.sql. Not a migration: the Supabase CLI never applies this folder.
-- The app needs no rollback first: it goes on counting a photograph's tags itself, as it did before. No tag is changed.
-- Safe to run twice.

drop trigger if exists photo_tags_limit on public.photo_tags;
drop function if exists public.enforce_photo_tag_limit();
