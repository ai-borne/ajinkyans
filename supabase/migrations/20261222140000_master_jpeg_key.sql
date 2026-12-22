-- Let a photograph's stored original be master.jpg, the name uploads have used since speed fix 2 (#55).
--
-- WHY. Speed fix 2 made the stored original a high-quality JPEG, saved as photos/{id}/master.jpg, but the first
-- migration's rule on photos.master_key still took only photos/{id}/master.webp. The database therefore refused every
-- new photograph, and the member read "Could not save that photograph".
--
-- WHAT CHANGES. One rule, photos_master_key: it takes master.jpg or master.webp, each built from the photograph's own
-- id. Nothing else: another photograph's file, another type or another path is refused as before. photos_display_key
-- was widened the same way when the display copy became a JPEG (20261218120000_photo_thumbnails.sql).
--
-- WHAT DOES NOT CHANGE. No row, no column, no right, no function, no other rule. Every saved photograph already passes.
--
-- APPLY ORDER. Run supabase/checks/20261222140000_master_jpeg_key.pre.sql, then this file in one go in the SQL editor,
-- then supabase/checks/20261222140000_master_jpeg_key.post.sql: every row ok, and the KEEP rows equal the pre-check's.
-- No app has to be deployed first, and an older app keeps working. It is one statement, so the table is never without
-- the rule. Safe to run twice. Undo: supabase/rollbacks/20261222140000_master_jpeg_key.down.sql.

alter table public.photos
  drop constraint if exists photos_master_key,
  add constraint photos_master_key check (
    master_key in (
      'photos/' || id::text || '/master.webp',
      'photos/' || id::text || '/master.jpg'
    )
  );
