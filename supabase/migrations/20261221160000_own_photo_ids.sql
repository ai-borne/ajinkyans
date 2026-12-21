-- Phase 15b of docs/plans/social-redesign.md: the member's own photograph ids, for account deletion.
--
-- WHY. Deleting an account (Phase 15) deletes the files of every photograph the member posted before the sign-in service
-- deletes the member, whose photograph rows then cascade away. The server builds the file keys from the ids the member's
-- own session lists, but that session cannot read a photograph an admin removed, so those files stayed in storage after
-- the rows went, with nothing left to find them by.
--
-- WHAT CHANGES. One new function:
--   own_photo_ids()  security definer, empty search_path, stable, takes nothing. The id of every photograph the
--                    signed-in member (auth.uid()) posted, removed and held ones included, in id order. Nothing else:
--                    no other column, nobody else's rows. Supabase's default rights on it are revoked first, then only
--                    authenticated may call it: not visitors, not the server's key. It runs as its owner only because
--                    row security hides removed photographs from their own uploader; it reads nothing but the caller's rows.
--
-- WHAT DOES NOT CHANGE. No row, no table, no right on any table, column or sequence, no other function.
--
-- APPLY ORDER. After 20261221140000_account_deletion.sql. Run supabase/checks/20261221160000_own_photo_ids.pre.sql, then
-- this file in one go in the SQL editor, then supabase/checks/20261221160000_own_photo_ids.post.sql: every row ok, and the
-- KEEP rows equal the pre-check's. Apply it before the Phase 15 app goes live: its "Delete my account" calls it. Safe to
-- run twice. Undo: supabase/rollbacks/20261221160000_own_photo_ids.down.sql (roll the app back first).

create or replace function public.own_photo_ids()
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.photos p
  where p.uploader_id = (select auth.uid())
  order by p.id;
$$;

revoke all on function public.own_photo_ids() from public, anon, authenticated, service_role;
grant execute on function public.own_photo_ids() to authenticated;
