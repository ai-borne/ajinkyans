-- Undo 20261220180000_base_table_rights.sql. Not a migration: the Supabase CLI never applies this folder.
-- It gives back exactly the rights there were before: Supabase's default rights (all) on the five tables for
-- authenticated and service_role, the column grants of the earlier migrations, and the default rights on the guesses
-- sequence for anon, authenticated and service_role. Visitors (anon) held nothing on the five tables and still do.
-- No row is touched. The app never needs these; only undo this to return to the state before. Safe to run twice.

revoke all on table public.profiles, public.vouches, public.photos, public.photo_tags, public.notifications
  from public, anon, authenticated, service_role;

grant all on table public.profiles, public.vouches, public.photos, public.photo_tags, public.notifications
  to authenticated, service_role;
grant all on sequence public.glance_guesses_id_seq to anon, authenticated, service_role;

grant select (
  id, username, school_number, joining_year, passout_year, junior_house, senior_house, girls_hostel,
  city, profession, status, role, created_at, updated_at
) on table public.profiles to authenticated;
grant insert (
  id, username, school_number, joining_year, passout_year, junior_house, senior_house, girls_hostel,
  city, profession, status, role
) on table public.profiles to authenticated;
grant update (
  username, joining_year, passout_year, junior_house, senior_house, girls_hostel, city, profession
) on table public.profiles to authenticated;

grant select (id, subject_id, vouched_by, school_number, ip_hash, created_at) on table public.vouches to authenticated;

grant select (
  id, uploader_id, display_key, master_key, capture_year, decade, batch_year, house, occasion, occasion_note,
  deleted_at, deleted_by, created_at, capture_on, moderation_status, thumb_key, width, height, updated_at
) on table public.photos to authenticated;
grant insert (
  id, uploader_id, display_key, master_key, thumb_key, width, height, capture_year, capture_on,
  batch_year, house, occasion, occasion_note, moderation_status
) on table public.photos to authenticated;
grant update (deleted_at, deleted_by, moderation_status) on table public.photos to authenticated;

grant select (id, photo_id, school_number, created_by, created_at) on table public.photo_tags to authenticated;
grant insert (photo_id, school_number, created_by) on table public.photo_tags to authenticated;

grant select (
  id, user_id, kind, photo_id, school_number, actor_id, read_at, email_status, created_at
) on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;
