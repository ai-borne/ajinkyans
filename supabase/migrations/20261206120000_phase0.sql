-- Ajinkyans Phase 0. Text metadata only. Photos live in private R2.

create extension if not exists pgcrypto;

create type profile_status as enum ('pending', 'vouched');
create type profile_role as enum ('alumnus', 'captain', 'admin');
create type junior_house as enum ('nehru', 'shivaji');
create type senior_house as enum ('karve', 'rana_pratap', 'tilak', 'shastri');
create type photo_house as enum (
  'nehru',
  'shivaji',
  'karve',
  'rana_pratap',
  'tilak',
  'shastri',
  'savitribai_phule'
);
create type occasion as enum (
  'passing_out',
  'republic_day',
  'independence_day',
  'sports',
  'ncc',
  'founders_day',
  'reunion',
  'mess',
  'classroom',
  'trek',
  'other'
);

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  school_number text not null,
  joining_year integer not null,
  passout_year integer not null,
  junior_house junior_house,
  senior_house senior_house,
  girls_hostel boolean not null default false,
  city text,
  profession text,
  status profile_status not null default 'pending',
  role profile_role not null default 'alumnus',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_school_number_digits check (school_number ~ '^[0-9]{1,6}$'),
  constraint profiles_username_shape check (char_length(username) between 2 and 40),
  constraint profiles_years_order check (joining_year <= passout_year),
  constraint profiles_years_floor check (
    joining_year between 1961 and 2100
    and passout_year between 1961 and 2100
  ),
  constraint profiles_city_length check (city is null or char_length(city) <= 80),
  constraint profiles_profession_length check (profession is null or char_length(profession) <= 80)
);

create unique index profiles_school_number_key on profiles (school_number);
create unique index profiles_username_lower_key on profiles (lower(username));

create table vouches (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null unique references profiles (id) on delete cascade,
  vouched_by uuid not null references profiles (id),
  school_number text not null,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  constraint vouches_not_self check (subject_id <> vouched_by),
  constraint vouches_hash_length check (char_length(ip_hash) between 32 and 128)
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid not null references profiles (id),
  display_key text not null,
  master_key text not null,
  capture_year integer,
  decade integer generated always as (
    case when capture_year is null then null else (capture_year / 10) * 10 end
  ) stored,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  deleted_at timestamptz,
  deleted_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  constraint photos_display_key check (display_key = 'photos/' || id::text || '/display.webp'),
  constraint photos_master_key check (master_key = 'photos/' || id::text || '/master.webp'),
  constraint photos_capture_year check (capture_year is null or capture_year between 1900 and 2100),
  constraint photos_batch_year check (batch_year is null or batch_year between 1961 and 2100),
  constraint photos_occasion_note check (
    occasion_note is null
    or (occasion = 'other' and char_length(occasion_note) <= 80)
  )
);

create index photos_batch_created_idx on photos (batch_year, created_at desc);
create index photos_capture_year_idx on photos (capture_year);
create index photos_created_id_idx on photos (created_at desc, id desc) where deleted_at is null;
create index photos_uploader_created_idx on photos (uploader_id, created_at desc);

create table photo_tags (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references photos (id) on delete cascade,
  school_number text not null,
  created_by uuid not null references profiles (id),
  created_at timestamptz not null default now(),
  constraint photo_tags_school_number check (school_number ~ '^[0-9]{1,6}$'),
  constraint photo_tags_unique unique (photo_id, school_number)
);

create index photo_tags_school_number_idx on photo_tags (school_number);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null,
  photo_id uuid references photos (id) on delete cascade,
  school_number text,
  actor_id uuid references profiles (id),
  read_at timestamptz,
  email_status text,
  created_at timestamptz not null default now(),
  constraint notifications_email_status check (
    email_status is null or email_status in ('pending', 'sent', 'skipped', 'failed')
  )
);

create index notifications_user_created_idx on notifications (user_id, created_at desc);
create index notifications_actor_sent_idx on notifications (actor_id, created_at desc)
  where kind = 'photo_tag' and email_status = 'sent';

create table batch_captains (
  passout_year integer primary key,
  profile_id uuid not null references profiles (id),
  appointed_by uuid not null references profiles (id),
  created_at timestamptz not null default now(),
  constraint batch_captains_year check (passout_year between 1961 and 2100)
);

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

create or replace function is_vouched()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and status = 'vouched'
  );
$$;

create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and status = 'vouched' and role = 'admin'
  );
$$;

create or replace function vouch_for(subject uuid, ip_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  subject_number text;
  subject_status profile_status;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if subject = auth.uid() then
    raise exception 'you cannot vouch for yourself';
  end if;
  if ip_hash is null or char_length(ip_hash) < 32 then
    raise exception 'invalid ip hash';
  end if;
  if not exists (
    select 1 from profiles where id = auth.uid() and status = 'vouched'
  ) then
    raise exception 'only a vouched alumnus can vouch';
  end if;

  select school_number, status into subject_number, subject_status
  from profiles where id = subject;
  if subject_number is null then
    raise exception 'profile not found';
  end if;
  if subject_status = 'vouched' then
    raise exception 'already vouched';
  end if;

  insert into vouches (subject_id, vouched_by, school_number, ip_hash)
  values (subject, auth.uid(), subject_number, ip_hash);

  perform set_config('ajinkyans.privileged', '1', true);
  update profiles set status = 'vouched' where id = subject and status = 'pending';
end;
$$;

create or replace function promote_founder(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('ajinkyans.privileged', '1', true);
  update profiles
  set status = 'vouched', role = 'admin'
  where id = target;
  if not found then
    raise exception 'profile not found';
  end if;
end;
$$;

create or replace function appoint_captain(target uuid, year integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  previous uuid;
begin
  if not is_admin() then
    raise exception 'admin only';
  end if;
  if year < 1961 or year > extract(year from now())::int + 1 then
    raise exception 'invalid year';
  end if;
  if not exists (
    select 1 from profiles where id = target and status = 'vouched'
  ) then
    raise exception 'captain must be a vouched alumnus';
  end if;

  select profile_id into previous from batch_captains where passout_year = year;

  insert into batch_captains (passout_year, profile_id, appointed_by)
  values (year, target, auth.uid())
  on conflict (passout_year) do update
    set profile_id = excluded.profile_id,
        appointed_by = excluded.appointed_by,
        created_at = now();

  perform set_config('ajinkyans.privileged', '1', true);
  update profiles set role = 'captain' where id = target and role = 'alumnus';

  if previous is not null and previous <> target then
    update profiles
    set role = 'alumnus'
    where id = previous
      and role = 'captain'
      and not exists (select 1 from batch_captains where profile_id = previous);
  end if;
end;
$$;

create or replace function search_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house photo_house default null,
  p_occasion occasion default null,
  p_school_number text default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  decade integer,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    uploader.school_number,
    p.capture_year,
    p.decade,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.created_at
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and (p_batch is null or p.batch_year = p_batch)
    and (p_decade is null or p.decade = p_decade)
    and (p_house is null or p.house = p_house)
    and (p_occasion is null or p.occasion = p_occasion)
    and (
      p_school_number is null
      or exists (
        select 1 from photo_tags t
        where t.photo_id = p.id and t.school_number = p_school_number
      )
      or uploader.school_number = p_school_number
    )
    and (
      p_before is null
      or p.created_at < p_before
      or (p.created_at = p_before and p_before_id is not null and p.id < p_before_id)
    )
  order by p.created_at desc, p.id desc
  limit least(coalesce(p_limit, 24), 48);
$$;

create or replace function tag_email_candidates(p_photo_id uuid)
returns table (
  notification_id uuid,
  to_email text,
  school_number text,
  photo_id uuid
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select n.id, u.email::text, n.school_number, n.photo_id
  from notifications n
  join auth.users u on u.id = n.user_id
  where n.photo_id = p_photo_id
    and n.actor_id = auth.uid()
    and n.kind = 'photo_tag'
    and n.email_status = 'pending';
$$;

create or replace function tag_emails_sent_today()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from notifications
  where actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= utc_day_start();
$$;

create or replace function complete_tag_email(notification_id uuid, status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if status not in ('sent', 'skipped', 'failed') then
    raise exception 'invalid email status';
  end if;
  update notifications
  set email_status = status
  where id = notification_id
    and actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'pending';
end;
$$;

alter table profiles enable row level security;
alter table vouches enable row level security;
alter table photos enable row level security;
alter table photo_tags enable row level security;
alter table notifications enable row level security;
alter table batch_captains enable row level security;

alter table profiles force row level security;
alter table vouches force row level security;
alter table photos force row level security;
alter table photo_tags force row level security;
alter table notifications force row level security;
alter table batch_captains force row level security;

create policy profiles_select on profiles
for select to authenticated
using (id = auth.uid() or is_vouched());

create policy profiles_insert on profiles
for insert to authenticated
with check (
  id = auth.uid()
  and status = 'pending'
  and role = 'alumnus'
);

create policy profiles_update on profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy vouches_select on vouches
for select to authenticated
using (is_vouched());

create policy photos_select on photos
for select to authenticated
using (deleted_at is null and is_vouched());

create policy photos_insert on photos
for insert to authenticated
with check (uploader_id = auth.uid() and is_vouched());

create policy photos_soft_delete on photos
for update to authenticated
using (
  deleted_at is null
  and is_vouched()
  and (
    is_admin()
    or exists (
      select 1
      from batch_captains c
      join profiles uploader on uploader.id = photos.uploader_id
      where c.profile_id = auth.uid()
        and (
          c.passout_year = photos.batch_year
          or c.passout_year = uploader.passout_year
        )
    )
  )
)
with check (deleted_at is not null and deleted_by = auth.uid());

create policy photo_tags_select on photo_tags
for select to authenticated
using (is_vouched());

create policy photo_tags_insert on photo_tags
for insert to authenticated
with check (
  created_by = auth.uid()
  and is_vouched()
  and exists (
    select 1 from photos
    where photos.id = photo_id and photos.deleted_at is null
  )
);

create policy notifications_select on notifications
for select to authenticated
using (user_id = auth.uid());

create policy notifications_update on notifications
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy batch_captains_select on batch_captains
for select to authenticated
using (is_vouched());

revoke all on profiles, vouches, photos, photo_tags, notifications, batch_captains from public, anon;
revoke all on function utc_day_start() from public, anon;
revoke all on function lock_profile_columns() from public, anon, authenticated;
revoke all on function enforce_upload_quota() from public, anon, authenticated;
revoke all on function enforce_photo_year() from public, anon, authenticated;
revoke all on function notify_photo_tag() from public, anon, authenticated;
revoke all on function is_vouched() from public, anon;
revoke all on function is_admin() from public, anon;
revoke all on function vouch_for(uuid, text) from public, anon;
revoke all on function promote_founder(uuid) from public, anon, authenticated;
revoke all on function appoint_captain(uuid, integer) from public, anon;
revoke all on function search_photos(integer, integer, photo_house, occasion, text, timestamptz, uuid, integer) from public, anon;
revoke all on function tag_email_candidates(uuid) from public, anon;
revoke all on function tag_emails_sent_today() from public, anon;
revoke all on function complete_tag_email(uuid, text) from public, anon;

grant usage on schema public to authenticated;

grant select (
  id, username, school_number, joining_year, passout_year,
  junior_house, senior_house, girls_hostel, city, profession,
  status, role, created_at, updated_at
) on profiles to authenticated;

grant insert (
  id, username, school_number, joining_year, passout_year,
  junior_house, senior_house, girls_hostel, city, profession,
  status, role
) on profiles to authenticated;

grant update (
  username, joining_year, passout_year, junior_house, senior_house,
  girls_hostel, city, profession
) on profiles to authenticated;

grant select (id, subject_id, vouched_by, school_number, ip_hash, created_at) on vouches to authenticated;

grant select (
  id, uploader_id, display_key, master_key, capture_year, decade,
  batch_year, house, occasion, occasion_note, deleted_at, deleted_by, created_at
) on photos to authenticated;

grant insert (
  id, uploader_id, display_key, master_key, capture_year,
  batch_year, house, occasion, occasion_note
) on photos to authenticated;

grant update (deleted_at, deleted_by) on photos to authenticated;

grant select (id, photo_id, school_number, created_by, created_at) on photo_tags to authenticated;
grant insert (photo_id, school_number, created_by) on photo_tags to authenticated;

grant select (
  id, user_id, kind, photo_id, school_number, actor_id, read_at, email_status, created_at
) on notifications to authenticated;
grant update (read_at) on notifications to authenticated;

grant select (passout_year, profile_id, appointed_by, created_at) on batch_captains to authenticated;

grant execute on function is_vouched() to authenticated;
grant execute on function is_admin() to authenticated;
grant execute on function vouch_for(uuid, text) to authenticated;
grant execute on function appoint_captain(uuid, integer) to authenticated;
grant execute on function search_photos(integer, integer, photo_house, occasion, text, timestamptz, uuid, integer) to authenticated;
grant execute on function tag_email_candidates(uuid) to authenticated;
grant execute on function tag_emails_sent_today() to authenticated;
grant execute on function complete_tag_email(uuid, text) to authenticated;
grant execute on function promote_founder(uuid) to service_role;
