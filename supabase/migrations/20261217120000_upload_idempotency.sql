-- Stop a retried upload from saving the same photograph twice.
-- The phone sends one random upload key per photograph and keeps it across retries.
-- The database saves a key once per uploader, so a retry of a photograph that was
-- already saved cannot create a second row. The server returns the saved one instead.
--
-- Safe for existing rows: the column is optional and has no default, so every row that
-- exists today keeps a null key and nothing is rewritten, deleted or made stricter.
-- Old rows and uploads that send no key are never affected by the rule below.
-- Removed photographs keep their key, so a retry cannot bring a removed photograph back.

alter table photos add column if not exists upload_key uuid;

create unique index if not exists photos_uploader_upload_key_key
  on photos (uploader_id, upload_key)
  where upload_key is not null;

-- A saved key never changes, not even for a captain who may moderate the photograph.
create or replace function enforce_upload_key_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.upload_key is distinct from old.upload_key then
    raise exception 'upload key cannot be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists photos_upload_key_immutable on photos;

create trigger photos_upload_key_immutable
before update on photos
for each row execute function enforce_upload_key_immutable();

revoke all on function enforce_upload_key_immutable() from public, anon, authenticated;
