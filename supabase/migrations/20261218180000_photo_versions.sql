-- Give every photograph a version for its files, so a changed file gets a new address.
--   updated_at  when the photograph's row last changed. The image address carries it as ?v=<digits>, so a browser can
--               keep each file for a year, and a photograph whose files are rewritten (the orientation repair, the
--               thumbnail backfill) loads from a new address.
-- A trigger moves it on EVERY update of the row, whoever makes the update and whatever they set it to. A writer cannot
-- forget to move it, and cannot set it back. It always moves forward, by at least a microsecond, even if two updates
-- share a clock reading or a stored time is ahead of the clock. Updating a caption also moves it. That costs one
-- re-download, which is the safe side: a version that is too new only wastes a download, one that is too old shows a
-- stale picture for as long as the browser keeps it.
--
-- Safe for existing rows: the column has a default, so every row that exists today is given the time this runs. That
-- gives every address a new version once, and no photograph, file, key or access rule is rewritten, deleted or loosened.
-- No search, glance or review function changes: the server reads the version with one extra select from photos.
-- Safe to apply twice. The undo script is supabase/rollbacks/20261218180000_photo_versions.down.sql.
-- Apply this BEFORE the app that reads updated_at is deployed.

alter table photos add column if not exists updated_at timestamptz not null default now();

create or replace function touch_photo_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

drop trigger if exists photos_touch_updated_at on photos;
create trigger photos_touch_updated_at
before update on photos
for each row execute function touch_photo_updated_at();

-- Members can read it. Signed-in members may also hold update rights on photos (Supabase grants the authenticated role
-- table-wide update by default), so nothing here relies on a grant to stop a write: the trigger always overwrites
-- whatever value is sent, so the version cannot be set by anyone.
grant select (updated_at) on photos to authenticated;
