-- Undo 20261218200000_captain_review.sql. Not a migration: the Supabase CLI never applies this folder.
-- Run it by hand, in one go, only if the captain review guard has to come out.
--
-- After this a captain can release a held photograph from their batch again, through the database or the app's
-- allow route (the row rules allow it, as before the guard). The app then cannot read the setting and treats captain
-- review as off, so the review page and menu link stay admin only until the setting exists again.
-- Photographs and their statuses are never touched. Safe to run twice.

drop trigger if exists photos_guard_release on photos;
drop function if exists guard_photo_release();
drop function if exists captain_review_enabled();
delete from app_flags where key = 'captain_review';
