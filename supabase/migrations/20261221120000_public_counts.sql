-- Phase 12 of docs/plans/social-redesign.md: public counts (database only; nothing changes on screen until Phase 13).
--
-- WHY. Sunil's decision 7 of the first round: the landing page shows the real number of alumni and batches. His later
-- decision: real counts only, never inflated. So the figures come from the database, and from nowhere else.
--
-- WHAT CHANGES.
--   public_counts()   new. Returns one row of two whole numbers:
--                       alumni   profiles that can open the archive now: vouched, or every profile while vouching is
--                                off (the same rule as is_vouched()).
--                       batches  the distinct pass-out years among those profiles.
--                     It takes no argument and returns nothing else: no name, year, house, place or list. It runs as its
--                     owner (a visitor holds no right on profiles) with an empty search_path, and only reads. Supabase
--                     grants every new function in public to anon, authenticated and service_role, and Postgres to
--                     everyone, so all of that is revoked first; then only anon (the landing page, signed out) and
--                     authenticated may call it. The server's own key never needs it.
--
-- WHAT DOES NOT CHANGE. No row, table, row rule, trigger or other function. No right on any table, column or sequence
-- (20261220180000_base_table_rights.sql stays exactly as it is): a visitor still cannot read profiles.
--
-- APPLY ORDER. After 20261220180000_base_table_rights.sql. Run supabase/checks/20261221120000_public_counts.pre.sql,
-- then this file in one go in the SQL editor, then supabase/checks/20261221120000_public_counts.post.sql: every row ok,
-- and the KEEP rows equal the pre-check's. Nothing on screen calls it yet, so the PR may merge before or after; Phase 13
-- needs this applied first. Safe to run twice.
-- Undo: supabase/rollbacks/20261221120000_public_counts.down.sql (an app from Phase 13 on must be rolled back first).

create or replace function public.public_counts()
returns table (alumni integer, batches integer)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer, count(distinct p.passout_year)::integer
  from public.profiles p
  where p.status = 'vouched' or not public.vouching_enabled();
$$;

revoke all on function public.public_counts() from public, anon, authenticated, service_role;
grant execute on function public.public_counts() to anon, authenticated;
