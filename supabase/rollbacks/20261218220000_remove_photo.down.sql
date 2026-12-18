-- Undo 20261218220000_remove_photo.sql. Not a migration: the Supabase CLI never applies this folder.
-- Run it by hand, in one go, only if remove_photo() has to come out.
--
-- It puts the photos_moderate rule's USING part back to the exact text of 20261209133000_single_photo_update.sql, then drops
-- the two functions. After this, removing a photograph is refused again for everyone (the problem the migration
-- fixes), so undo the app's remove route change first, or that route has nothing to call.
-- Photographs are never touched. Safe to run twice.

alter policy photos_moderate on public.photos
using (
  deleted_at is null
  and (select is_vouched())
  and (
    (select is_admin())
    or exists (
      select 1
      from batch_captains c
      join profiles uploader on uploader.id = photos.uploader_id
      where c.profile_id = (select auth.uid())
        and (
          c.passout_year = photos.batch_year
          or c.passout_year = uploader.passout_year
        )
    )
  )
);

drop function if exists public.remove_photo(uuid);
drop function if exists public.can_moderate_photo(uuid, integer);
