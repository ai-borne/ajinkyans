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
