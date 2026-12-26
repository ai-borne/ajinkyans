-- Undo 20261226180000_tag_id_readable.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back to #105 first: from #106 on, the app cannot add school numbers to a posted photograph without this right.
-- Safe to run twice.

revoke select (id) on table public.photo_tags from authenticated;
