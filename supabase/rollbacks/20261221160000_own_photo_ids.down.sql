-- Undo 20261221160000_own_photo_ids.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back to before Phase 15b first: from then on "Delete my account" calls this function, and without it
-- every deletion stops before anything is deleted ("Nothing was removed").
--
-- It drops the one function the migration added. No row and no right on any table is touched. Safe to run twice.

drop function if exists public.own_photo_ids();
