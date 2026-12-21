-- Cleanup phase: least privilege on the two tables only the server side touches (app_flags, glance_guesses), the sequence
-- behind family-link guesses, and one branch of a photos row rule that nothing can reach.
--
-- WHY. Supabase grants every right on a new table to the server role by default. app_flags and glance_guesses were made
-- before the base-table hardening (20261220180000) and revoked the defaults from members and visitors only, so the
-- server role still holds every right on both. The audit in packages/core/src/base-table-rights.ts lists what the app's
-- server code really does with them:
--   app_flags       nothing. The only reader is vouching_enabled(), which runs as its owner, for members and visitors
--                   alike. The switches are flipped by hand in the SQL editor, as the owner.
--   glance_guesses  apps/web/lib/family-entry.ts, for a family-link guess: reads client_hash and created_at, removes a
--                   visitor's old guesses (by those two columns) and adds client_hash. id and created_at fill themselves.
--
-- WHAT CHANGES.
--   1. Every right on app_flags is revoked from public, anon, authenticated and the server role. Nobody but the owner
--      keeps one.
--   2. Every right on glance_guesses is revoked the same way, then the server role is given back read on client_hash and
--      created_at, add on client_hash, and remove.
--   3. glance_guesses_id_seq: every right is revoked again from public, anon, authenticated and the server role. 20261220180000
--      already did this, so on the live database it changes nothing; it is repeated so this file alone says who holds
--      what. id is an identity column, so adding a guess needs no right on the sequence.
--   4. photos_moderate's WITH CHECK keeps only its release branch (cleared and not removed). Its soft-delete branch let an
--      update through that removes the photograph, but a removed photograph fails the read rule (photos_select), so
--      Postgres refuses such an update anyway; members have also had no right to change deleted_at or deleted_by since
--      20261220180000. Removal is remove_photo()'s job, which runs as the owner and is not held back by row rules. The
--      USING part, the roles and the command are not touched.
--
-- WHAT DOES NOT CHANGE. No row, no function, no trigger, no other table's rights, no other row rule. The old family-link
-- read code and archive_glance stay until the old link has ended.
-- retired_batch_captains was dropped by 20261221140000 (Phase 14), so there is nothing left to narrow there.
--
-- APPLY ORDER. After 20261221160000_own_photo_ids.sql. Run supabase/checks/20261221180000_privilege_tidy.pre.sql, then
-- this file in the SQL editor, then supabase/checks/20261221180000_privilege_tidy.post.sql: every row ok, and the KEEP
-- rows equal the pre-check's. Safe to run twice.
-- Undo: supabase/rollbacks/20261221180000_privilege_tidy.down.sql.

revoke all on table public.app_flags from public, anon, authenticated, service_role;

revoke all on table public.glance_guesses from public, anon, authenticated, service_role;
grant select (client_hash, created_at), insert (client_hash) on table public.glance_guesses to service_role;
grant delete on table public.glance_guesses to service_role;

revoke all on sequence public.glance_guesses_id_seq from public, anon, authenticated, service_role;

-- One statement, so there is no moment with the rule missing.
alter policy photos_moderate on public.photos
with check (
  moderation_status = 'clear'
  and deleted_at is null
);
