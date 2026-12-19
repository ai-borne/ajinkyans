-- Undo 20261219140000_feed_newest_first.sql. Not a migration: the Supabase CLI never applies this folder.
--
-- Run it by hand, in one go, only after the app has been rolled back to one that calls search_photos (the app on the
-- Phase 5 branch calls feed_photos, and its Feed would stop loading). It drops feed_photos and its index. No row is
-- touched, and search_photos, which the migration left alone, keeps working. Safe to run twice.

drop function if exists public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer);
drop index if exists public.photos_feed_order_idx;
