-- Give every photograph a small thumbnail and remember its size.
--   thumb_key  where the ~480px thumbnail is stored. Empty until the thumbnail exists.
--   width, height  the master's size in pixels. The other copies' sizes follow from it.
-- New uploads also save the display copy as a JPEG (display.jpg). Photon's WebP encoder is lossless and far larger,
-- so the display_key rule now accepts display.jpg as well as the display.webp the existing photographs use.
-- The backfill (pnpm --filter web backfill:thumbnails) later points each existing photograph at a display.jpg it
-- makes from the master, in the same update that saves thumb_key, width and height. No further change is needed here.
--
-- Safe for existing rows: the three columns are optional with no default, so every row that exists today keeps
-- null and nothing is rewritten, deleted or made stricter. Every existing display_key already passes the wider rule.
-- Safe to apply twice. The undo script is supabase/rollbacks/20261218120000_photo_thumbnails.down.sql.
-- No search function changes: tiles read the thumbnail by id from /api/v1/photos/<id>/image/thumb.

alter table photos add column if not exists thumb_key text;
alter table photos add column if not exists width integer;
alter table photos add column if not exists height integer;

alter table photos drop constraint if exists photos_thumb_key;
alter table photos add constraint photos_thumb_key
  check (thumb_key is null or thumb_key = 'photos/' || id::text || '/thumb.jpg');

alter table photos drop constraint if exists photos_width_positive;
alter table photos add constraint photos_width_positive check (width is null or width > 0);

alter table photos drop constraint if exists photos_height_positive;
alter table photos add constraint photos_height_positive check (height is null or height > 0);

-- A size is both sides or neither, so a page never gets half a shape.
alter table photos drop constraint if exists photos_size_together;
alter table photos add constraint photos_size_together check ((width is null) = (height is null));

alter table photos drop constraint if exists photos_display_key;
alter table photos add constraint photos_display_key check (
  display_key in (
    'photos/' || id::text || '/display.webp',
    'photos/' || id::text || '/display.jpg'
  )
);

grant select (thumb_key, width, height) on photos to authenticated;
grant insert (thumb_key, width, height) on photos to authenticated;
