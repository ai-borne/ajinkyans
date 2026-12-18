-- Undo 20261218120000_photo_thumbnails.sql. Not a migration: the Supabase CLI never applies this folder.
-- Run it by hand, in one go, only if the thumbnails have to come out.
--
-- It drops the three columns and their rules. Photographs are never deleted or changed. The thumbnail files already
-- written to storage stay there, unused. Safe to run twice.
--
-- The display_key rule goes back to display.webp only when that is safe. A photograph saved after the migration
-- has a display.jpg file, and the strict rule would refuse it, so then the wider rule stays and a notice says so.

alter table photos drop constraint if exists photos_thumb_key;
alter table photos drop constraint if exists photos_width_positive;
alter table photos drop constraint if exists photos_height_positive;
alter table photos drop constraint if exists photos_size_together;

alter table photos drop column if exists thumb_key;
alter table photos drop column if exists width;
alter table photos drop column if exists height;

do $$
declare
  jpeg_display_count integer;
begin
  select count(*) into jpeg_display_count from photos where display_key like '%/display.jpg';
  if jpeg_display_count > 0 then
    raise notice 'Kept the wider photos_display_key rule: % photograph(s) already have a display.jpg file.', jpeg_display_count;
  else
    alter table photos drop constraint if exists photos_display_key;
    alter table photos add constraint photos_display_key
      check (display_key = 'photos/' || id::text || '/display.webp');
  end if;
end;
$$;
