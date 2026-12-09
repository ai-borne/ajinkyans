-- Replace the two photo update policies with one.
-- Allow sets clear. Remove still soft-deletes. A captain cannot do both at once
-- unless the row is deleted by them, and nobody can set a non-clear status.

drop policy if exists photos_allow on photos;
drop policy if exists photos_soft_delete on photos;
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
