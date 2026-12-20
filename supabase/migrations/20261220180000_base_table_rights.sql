-- Least privilege on the five oldest tables: profiles, vouches, photos, photo_tags and notifications, and on the sequence
-- behind family-link guesses (glance_guesses_id_seq).
--
-- WHY. Supabase grants every right on a new table, function and sequence to anon, authenticated and service_role by
-- default. 20261206120400_rls.sql granted members column rights on these tables but revoked the defaults only from anon,
-- so the column grants were not the whole story. This migration leaves each role exactly the rights the app uses, as
-- the audit in packages/core/src/base-table-rights.ts lists them, flow by flow. Row security is unchanged.
--
-- WHAT CHANGES. Every right on the five tables is revoked from public, anon, authenticated and service_role, then only
-- these are granted back, per column:
--   profiles       members: read every column (select *); add the profile's columns at onboarding; change the eight
--                  columns of the profile form.
--   vouches        nobody: vouching runs only through vouch_for, as the owner.
--   photos         members: read every column (select *); add a new photograph's columns, its upload key included;
--                  change moderation_status (an admin releasing a held photograph; row rules and the release guard
--                  still decide). Removing is remove_photo's job, so members no longer change deleted_at or deleted_by.
--                  The server: read the ten columns it looks up or lists; change moderation_status and the copies the
--                  thumbnail backfill makes (display_key, thumb_key, width, height).
--   photo_tags     members: read photo_id and school_number (tagged names, the feed); add a tag.
--   notifications  members: read every column (the bell, select *); change read_at.
-- Nobody keeps a table-wide right, nor remove, empty, reference, trigger or maintain. glance_guesses_id_seq is left to its
-- owner: its column is an identity column, so adding a guess needs no right on the sequence.
--
-- WHAT DOES NOT CHANGE. No row, no row rule, no function, no trigger. Functions that run as their owner (vouch_for,
-- promote_founder, remove_photo, the tag-email and family-link functions, every notify trigger) keep working as before.
-- rls_auto_enable and the right to make temporary tables are Supabase's and are not touched.
--
-- APPLY ORDER. After 20261220160000_glance_read_only.sql. Run supabase/checks/20261220180000_base_table_rights.pre.sql,
-- then this file in the SQL editor, then supabase/checks/20261220180000_base_table_rights.post.sql: every row ok, and the
-- KEEP rows equal the pre-check's. Safe to run twice.
-- Undo: supabase/rollbacks/20261220180000_base_table_rights.down.sql.

revoke all on table public.profiles, public.vouches, public.photos, public.photo_tags, public.notifications
  from public, anon, authenticated, service_role;
revoke all on sequence public.glance_guesses_id_seq from public, anon, authenticated, service_role;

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

grant select (
  id, uploader_id, display_key, master_key, capture_year, decade, batch_year, house, occasion, occasion_note,
  deleted_at, deleted_by, created_at, capture_on, moderation_status, upload_key, thumb_key, width, height, updated_at
) on table public.photos to authenticated;
grant insert (
  id, uploader_id, display_key, master_key, thumb_key, width, height, upload_key, capture_year, capture_on,
  batch_year, house, occasion, occasion_note, moderation_status
) on table public.photos to authenticated;
grant update (moderation_status) on table public.photos to authenticated;

grant select (
  id, display_key, master_key, thumb_key, width, height, created_at, updated_at, moderation_status, deleted_at
) on table public.photos to service_role;
grant update (moderation_status, display_key, thumb_key, width, height) on table public.photos to service_role;

grant select (photo_id, school_number) on table public.photo_tags to authenticated;
grant insert (photo_id, school_number, created_by) on table public.photo_tags to authenticated;

grant select (
  id, user_id, kind, photo_id, school_number, actor_id, read_at, email_status, created_at
) on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;
