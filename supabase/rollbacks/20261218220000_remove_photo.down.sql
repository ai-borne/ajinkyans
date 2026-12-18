-- Undo 20261218220000_remove_photo.sql. Not a migration: the Supabase CLI never applies this folder.
-- Run it by hand, in one go, only if remove_photo() has to come out.
--
-- It puts the photos_moderate row rule back to the exact text of 20261209133000_single_photo_update.sql, then drops
-- the two functions. After this, removing a photograph is refused again for everyone (the problem the migration
-- fixes), so undo the app's remove route change first, or that route has nothing to call.
-- Photographs are never touched. Safe to run twice.

drop policy if exists photos_moderate on photos;
create policy photos_moderate on photos
for update to authenticated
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
)
with check (
  (
    deleted_at is not null
    and deleted_by = (select auth.uid())
  )
  or (
    moderation_status = 'clear'
    and deleted_at is null
  )
);

drop function if exists remove_photo(uuid);
drop function if exists can_moderate_photo(uuid, integer);
