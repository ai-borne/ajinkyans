-- The database serves a member's request only while their session is open.
--
-- WHAT CHANGES. The database's web door (the Data API) runs refuse_ended_session() before every request. For a request with a
-- member's pass it looks the session up by its key, and answers 401 (PT401) when it is not open. Visitors and the server have no
-- session and are not asked.
-- WHAT DOES NOT CHANGE. No table, row, right, row rule or other function.
--
-- APPLY ORDER. AFTER the app that knows the 401 is deployed. Run supabase/checks/20270102120000_open_sessions_only.pre.sql, then this file
-- in the SQL editor, then supabase/checks/20270102120000_open_sessions_only.post.sql: every row ok, and the KEEP row equals the
-- pre-check's. Then open the Feed.
-- Safe to run twice. Undo: supabase/rollbacks/20270102120000_open_sessions_only.down.sql.

create or replace function public.refuse_ended_session()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pass jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if pass ->> 'role' = 'authenticated' and not exists (
    select 1 from auth.sessions s
    where s.id = (pass ->> 'session_id')::uuid
      and s.user_id = (pass ->> 'sub')::uuid
      and (s.not_after is null or s.not_after > now())
  ) then
    raise sqlstate 'PT401' using message = 'the session has ended';
  end if;
end;
$$;
-- The door runs it as whoever is asking, so all three may.
revoke all on function public.refuse_ended_session() from public;
grant execute on function public.refuse_ended_session() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.refuse_ended_session';
notify pgrst, 'reload config';
