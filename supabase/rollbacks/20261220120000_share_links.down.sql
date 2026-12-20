-- Undo 20261220120000_share_links.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first, to a version before Phase 11 (the first that makes or opens share links).
-- It drops the two service-role functions, the private live-link rule, the share_links table with every link in it, and
-- the share_kind type. Every share link sent stops working for good: applying the migration again starts with no links,
-- and new links get new tokens. The whole-archive family link (archive_glance, glance_photos) and glance_guesses are not
-- touched. No other row is changed. Run it in one go in the SQL editor. Safe to run twice.

drop function if exists public.share_link_header(text);
drop function if exists public.shared_photos(text, timestamptz, uuid, integer);
drop function if exists public.share_link_live(text);
drop table if exists public.share_links;
drop type if exists public.share_kind;
