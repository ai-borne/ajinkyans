-- Undo 20261229120000_photo_erasure.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back FIRST, then run this. No photograph changes. What is lost is the list of removed photographs whose files are gone
-- already; if the migration is applied again they are erased once more, which does no harm.
-- Safe to run twice.

drop function if exists public.note_photos_erased(uuid[]);
drop function if exists public.removed_photo_ids(integer);
drop index if exists public.photos_removed_at_idx;
drop table if exists public.erased_photos;
