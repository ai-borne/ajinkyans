-- Vouching stays in the schema and is switched off.
-- A saved profile may use the archive while app_flags.vouching is false.
-- Turn it back on with:
--   update app_flags set enabled = true where key = 'vouching';
-- Profiles created while it is off stay pending, so that update closes the archive on them
-- until someone vouches.

create table app_flags (
  key text primary key,
  enabled boolean not null
);

insert into app_flags (key, enabled) values ('vouching', false);

alter table app_flags enable row level security;
alter table app_flags force row level security;
revoke all on app_flags from public, anon, authenticated;

create or replace function vouching_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select enabled from app_flags where key = 'vouching'), true);
$$;

create or replace function is_vouched()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (status = 'vouched' or not vouching_enabled())
  );
$$;

revoke all on function vouching_enabled() from public, anon;
grant execute on function vouching_enabled() to anon, authenticated;
