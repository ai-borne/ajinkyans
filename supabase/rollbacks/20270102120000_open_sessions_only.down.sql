-- Undo 20270102120000_open_sessions_only.sql. Not a migration: the Supabase CLI never applies this folder.
-- The door stops asking first, and then the function goes. No row changes.
-- Safe to run twice.

alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
drop function if exists public.refuse_ended_session();
