-- Capture date, a caption of 160 characters on every occasion, and a burst of 40
-- photographs per 10 minutes. Those limits are OCCASION_NOTE_MAX, UPLOAD_BURST_LIMIT,
-- and UPLOAD_BURST_WINDOW_MINUTES in packages/core.

alter table photos add column capture_on date;

alter table photos drop constraint photos_occasion_note;

alter table photos add constraint photos_occasion_note check (
  occasion_note is null or char_length(occasion_note) <= 160
);

alter table photos add constraint photos_capture_pair check (
  capture_on is null
  or (
    capture_year = extract(year from capture_on)::integer
    and capture_on between date '1900-01-01' and date '2100-12-31'
  )
);

grant select (capture_on) on photos to authenticated;
grant insert (capture_on) on photos to authenticated;

create or replace function upload_burst_count()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from photos
  where uploader_id = auth.uid()
    and created_at >= now() - interval '10 minutes';
$$;

revoke all on function upload_burst_count() from public, anon;
grant execute on function upload_burst_count() to authenticated;

create or replace function enforce_upload_burst()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uploads integer;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-burst'), hashtext(new.uploader_id::text));
  select count(*)::integer into uploads
  from photos
  where uploader_id = new.uploader_id
    and created_at >= now() - interval '10 minutes';
  if uploads >= 40 then
    raise exception 'upload burst limit reached' using errcode = 'P4290';
  end if;
  return new;
end;
$$;

drop trigger if exists photos_burst on photos;

create trigger photos_burst
before insert on photos
for each row execute function enforce_upload_burst();

revoke all on function enforce_upload_burst() from public, anon, authenticated;
