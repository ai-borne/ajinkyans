-- Undo 20261221180000_privilege_tidy.sql. Not a migration: the Supabase CLI never applies this folder.
-- It gives back exactly what there was before: Supabase's default rights (all) for the server role on app_flags and
-- glance_guesses, and photos_moderate's WITH CHECK with its soft-delete branch. Members and visitors held nothing on the
-- two tables and still do. Nobody held anything on glance_guesses_id_seq before (20261220180000), so it is left alone.
-- No row is touched. The app never needs this; only undo the migration to return to the state before. Safe to run twice.

revoke all on table public.app_flags, public.glance_guesses from public, anon, authenticated, service_role;
grant all on table public.app_flags, public.glance_guesses to service_role;

alter policy photos_moderate on public.photos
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
