-- Undo 20261220160000_glance_read_only.sql. Not a migration: the Supabase CLI never applies this folder.
-- It gives the service role back exactly the rights it held on archive_glance after Phase 11 on Supabase: read, remove,
-- empty, reference, trigger and maintain (never add or change, which Phase 11 took away). No row is touched. The app
-- never needs these; only undo this to return to the state before the fix. Safe to run twice.

grant delete, truncate, references, trigger, maintain on table public.archive_glance to service_role;
