-- Let an admin or batch captain remove a photograph. DRAFT: written and tested, NOT applied to Supabase.
--
-- THE PROBLEM. Removing a photograph is an update that sets deleted_at and deleted_by. Postgres checks the row a
-- statement writes against the SELECT rule (photos_select) as well as the UPDATE rule, whenever the statement reads
-- any column, and every real update does (even "where id = ..."). photos_select says a removed row (deleted_at not
-- null) is invisible, so the row an admin or captain has just written always fails it, and Postgres refuses with
-- "new row violates row-level security policy". The UPDATE rule already allows the removal; it never gets the chance.
-- Loosening that rule changes nothing. Showing removed rows to their remover would leak them into every query that
-- relies on the SELECT rule to hide them. So the removal moves into a function that runs with the owner's rights.
--
-- ONE RULE, ONE PLACE. "Who may moderate this photograph" (an admin, or the captain of its batch or of its uploader's
-- pass-out year) was written inside the photos_moderate policy. It now lives in can_moderate_photo(), and the policy
-- and remove_photo() both call it, so they cannot drift apart. The policy means exactly what it did before.
--
-- NOT AFFECTED: releasing a held photograph (the policy and the captain review guard), who can see what, any
-- photograph or any row. This file adds two functions and points one policy's USING part at the shared rule.
--
-- AFTER YOU APPLY IT the app's remove route must call remove_photo() instead of updating the row (one change in
-- apps/web/app/api/v1/photos/[id]/delete/route.ts). Apply this first, then deploy that change.
--
-- Safe to run twice. Undo with supabase/rollbacks/20261218220000_remove_photo.down.sql.

create or replace function can_moderate_photo(p_uploader uuid, p_batch integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select is_admin())
    or exists (
      select 1
      from batch_captains c
      join profiles uploader on uploader.id = p_uploader
      where c.profile_id = (select auth.uid())
        and (
          c.passout_year = p_batch
          or c.passout_year = uploader.passout_year
        )
    );
$$;

create or replace function remove_photo(p_photo_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid := (select auth.uid());
  v_removed uuid;
begin
  if v_member is null or not (select is_vouched()) then
    return null;
  end if;
  update photos
  set deleted_at = now(), deleted_by = v_member
  where id = p_photo_id
    and deleted_at is null
    and can_moderate_photo(uploader_id, batch_year)
  returning id into v_removed;
  return v_removed;
end;
$$;

revoke all on function can_moderate_photo(uuid, integer) from public, anon;
revoke all on function remove_photo(uuid) from public, anon;
grant execute on function can_moderate_photo(uuid, integer) to authenticated;
grant execute on function remove_photo(uuid) to authenticated;

-- Only the rule's USING part changes, in one statement (no moment with the rule missing), and it means exactly what it
-- did: a vouched member, on a photograph not yet removed, who is an admin or the batch's captain. The WITH CHECK part
-- (what a change may leave behind) is not touched.
alter policy photos_moderate on photos
using (
  deleted_at is null
  and (select is_vouched())
  and (select can_moderate_photo(uploader_id, batch_year))
);
