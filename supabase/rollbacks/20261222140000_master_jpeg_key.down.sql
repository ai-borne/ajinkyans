-- Undo 20261222140000_master_jpeg_key.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back to before speed fix 2 (#55) first: every app since then saves master.jpg, and the strict rule
-- refuses all of its uploads.
--
-- The rule goes back to master.webp only while no photograph has a master.jpg. Once one has, the strict rule would
-- refuse a photograph that is already saved, so the wider rule stays and a notice says so. No row is changed. Safe to
-- run twice.

do $$
declare
  jpeg_masters integer;
begin
  select count(*) into jpeg_masters from public.photos where master_key like '%/master.jpg';
  if jpeg_masters > 0 then
    raise notice 'Kept the wider photos_master_key rule: % photograph(s) already have a master.jpg file.', jpeg_masters;
  else
    alter table public.photos
      drop constraint if exists photos_master_key,
      add constraint photos_master_key check (master_key = 'photos/' || id::text || '/master.webp');
  end if;
end;
$$;
