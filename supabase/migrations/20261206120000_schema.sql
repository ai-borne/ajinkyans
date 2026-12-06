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
