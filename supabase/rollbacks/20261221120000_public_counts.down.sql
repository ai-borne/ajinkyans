-- Undo 20261221120000_public_counts.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back to before Phase 13 first: from then on the landing page calls this function.
-- It drops public_counts() and nothing else. No row, table or right on any table is touched. Safe to run twice.

drop function if exists public.public_counts();
