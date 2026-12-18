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
-- Uploaders get no right to remove their own photograph: the row rules never gave them one, and this adds none.
--
-- HOW EACH FUNCTION IS SET UP, AND WHY.
--   remove_photo      security definer, because the owner's rights are the whole point (the write has to get past the
--                     SELECT rule). It takes only the photograph's id. Who is asking comes from auth.uid(), and the
--                     uploader and batch that are judged come from the photograph's own row, never from the caller.
--                     It only ever sets deleted_at from null to now(), so it cannot restore, re-stamp or edit anything.
--   can_moderate_photo security invoker: it runs with the caller's own rights, exactly as the inline rule always did, so
--                     it can see nothing the caller could not already see. Inside remove_photo it runs with the owner's.
--   both              set search_path = '' and name every table and function with its schema. With a search path that
--                     lists "public" alone, Postgres still looks in the caller's own temporary tables first, so a
--                     member could make a look-alike "batch_captains" table, appoint themselves in it, and have a
--                     definer function believe it. An empty search path closes that. The triggers that fire on a photo
--                     update all set their own search path, so none is affected by this.
--   grants            nobody but signed-in members (revoked from public and anon, granted to authenticated).
--
-- NOT CHANGED HERE: is_admin(), is_vouched() and the other older definer functions still use "set search_path = public".
-- remove_photo() calls the first two, so it is only as hard to fool as they are. See the pull request for that finding.
--
-- NOT AFFECTED: releasing a held photograph (the policy and the captain review guard), who can see what, any
-- photograph or any row. This file adds two functions and points one policy's USING part at the shared rule.
--
-- AFTER YOU APPLY IT the app's remove route calls remove_photo() instead of updating the row
-- (apps/web/app/api/v1/photos/[id]/delete/route.ts). Apply this first, then deploy that change.
--
-- Safe to run twice. Undo with supabase/rollbacks/20261218220000_remove_photo.down.sql.

create or replace function public.can_moderate_photo(p_uploader uuid, p_batch integer)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select public.is_admin())
    or exists (
      select 1
      from public.batch_captains c
      join public.profiles uploader on uploader.id = p_uploader
      where c.profile_id = (select auth.uid())
        and (
          c.passout_year = p_batch
          or c.passout_year = uploader.passout_year
        )
    );
$$;

create or replace function public.remove_photo(p_photo_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
  v_removed uuid;
begin
  if v_member is null or not (select public.is_vouched()) then
    return null;
  end if;
  update public.photos
  set deleted_at = now(), deleted_by = v_member
  where id = p_photo_id
    and deleted_at is null
    and public.can_moderate_photo(uploader_id, batch_year)
  returning id into v_removed;
  return v_removed;
end;
$$;

revoke all on function public.can_moderate_photo(uuid, integer) from public, anon;
revoke all on function public.remove_photo(uuid) from public, anon;
grant execute on function public.can_moderate_photo(uuid, integer) to authenticated;
grant execute on function public.remove_photo(uuid) to authenticated;

-- Only the rule's USING part changes, in one statement (no moment with the rule missing), and it means exactly what it
-- did: a vouched member, on a photograph not yet removed, who is an admin or the batch's captain. The WITH CHECK part
-- (what a change may leave behind) is not touched.
alter policy photos_moderate on public.photos
using (
  deleted_at is null
  and (select public.is_vouched())
  and (select public.can_moderate_photo(uploader_id, batch_year))
);
