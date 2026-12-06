create or replace function utc_day_start()
returns timestamptz
language sql
stable
as $$
  select (date_trunc('day', now() at time zone 'utc') at time zone 'utc');
$$;

create or replace function lock_profile_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    if new.joining_year > extract(year from now())::int + 1
      or new.passout_year > extract(year from now())::int + 1 then
      raise exception 'year is out of range';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.school_number is distinct from old.school_number then
      raise exception 'school number is locked';
    end if;
    if current_setting('ajinkyans.privileged', true) is distinct from '1' then
      if new.status is distinct from old.status then
        raise exception 'status is locked';
      end if;
      if new.role is distinct from old.role then
        raise exception 'role is locked';
      end if;
    end if;
    new.updated_at = now();
  end if;
  return new;
end;
$$;

create trigger profiles_lock
before insert or update on profiles
for each row execute function lock_profile_columns();

create or replace function enforce_upload_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uploads integer;
begin
  select count(*) into uploads
  from photos
  where uploader_id = new.uploader_id
    and created_at >= utc_day_start();
  if uploads >= 20 then
    raise exception 'daily upload limit reached';
  end if;
  return new;
end;
$$;

create trigger photos_quota
before insert on photos
for each row execute function enforce_upload_quota();

create or replace function enforce_photo_year()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.capture_year is not null and new.capture_year > extract(year from now())::int + 1 then
    raise exception 'capture year is out of range';
  end if;
  if new.batch_year is not null and new.batch_year > extract(year from now())::int + 1 then
    raise exception 'batch year is out of range';
  end if;
  return new;
end;
$$;

create trigger photos_year
before insert or update on photos
for each row execute function enforce_photo_year();

create or replace function notify_photo_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into notifications (user_id, kind, photo_id, school_number, actor_id, email_status)
  select p.id, 'photo_tag', new.photo_id, new.school_number, new.created_by, 'pending'
  from profiles p
  where p.school_number = new.school_number
    and p.id <> new.created_by;
  return new;
end;
$$;

create trigger photo_tags_notify
after insert on photo_tags
for each row execute function notify_photo_tag();
