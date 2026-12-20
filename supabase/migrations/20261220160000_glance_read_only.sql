-- Fix to Phase 11 (20261220140000_share_link_expiry.sql): the whole-archive family link is read only for the server.
--
-- WHY. Supabase grants every new table's rights to the service role by default. archive_glance was made that way, and
-- Phase 11 revoked only add and change, so live the service role still held remove, empty, reference, trigger and
-- maintain on it, and Phase 11's post-check row 6 said not ok. The server only ever reads this row now.
--
-- WHAT CHANGES. The service role holds exactly read on public.archive_glance: every right is revoked, then read is
-- granted back. Signed-in members and visitors already hold nothing on it.
--
-- WHAT DOES NOT CHANGE. No row. glance_photos and the link's 72 hours are untouched; the old link keeps working until it
-- ends. No other table.
--
-- APPLY ORDER. Phase 11 applied first. Run supabase/checks/20261220160000_glance_read_only.pre.sql, then this file in the
-- SQL editor, then supabase/checks/20261220160000_glance_read_only.post.sql, then Phase 11's post-check again: every row
-- should now say ok. Safe to run twice.
-- Undo: supabase/rollbacks/20261220160000_glance_read_only.down.sql.

revoke all on table public.archive_glance from service_role;
grant select on table public.archive_glance to service_role;
