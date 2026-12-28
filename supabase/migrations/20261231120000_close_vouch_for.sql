-- A vouch is written by the server (2 of 2: the way used before is taken away).
--
-- WHAT CHANGES. vouch_for(uuid, text) is dropped. The app uses vouch_by_server (20261230120000_vouch_by_server.sql).
-- WHAT DOES NOT CHANGE. No vouch, row, table, right, row rule or other function.
--
-- APPLY ORDER. LAST, once the app that uses vouch_by_server is deployed. Run supabase/checks/20261231120000_close_vouch_for.pre.sql, then
-- this file in the SQL editor, then supabase/checks/20261231120000_close_vouch_for.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's.
-- Safe to run twice. Undo: supabase/rollbacks/20261231120000_close_vouch_for.down.sql.

drop function if exists public.vouch_for(uuid, text);
