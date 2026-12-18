-- Undo 20261218180000_photo_versions.sql. Not a migration: the Supabase CLI never applies this folder.
-- Run it by hand, in one go, only if the versioned image addresses have to come out.
--
-- Roll the app back FIRST. The app reads photos.updated_at, so running this while it is still deployed would make the
-- image route and the archive fail to read a version (the archive degrades to unversioned addresses, the image route
-- answers 503). Photographs, files and keys are never touched. Safe to run twice.

drop trigger if exists photos_touch_updated_at on photos;
drop function if exists touch_photo_updated_at();
alter table photos drop column if exists updated_at;
