-- Hardening search_path on definer functions. DRAFT: written and tested, NOT applied to Supabase.
-- SRP: one change, applied or undone as one unit in one transaction, so the fourteen functions are never left half hardened; splitting it would allow that.
--
-- WHAT CHANGES. Fourteen functions that run with their owner's rights (security definer) named the tables and
-- functions they use without a schema, and set search_path = public. Each is rewritten with search_path = '' and every
-- table, type and function named with its schema, so a name can only mean the object the function was written for.
-- remove_photo() and can_moderate_photo() were already written this way (20261218220000_remove_photo.sql).
--
-- WHAT DOES NOT CHANGE. Every body does what it did: same tests, same order, same messages and error codes. Argument
-- names, return types, volatility, security mode, owner and grants are untouched (create or replace keeps owner and
-- grants), and no rows are read or written by applying this. Nothing outside these functions is altered.
--
-- THE FUNCTIONS. is_vouched, is_admin, vouching_enabled, captain_review_enabled, vouch_for, promote_founder,
-- appoint_captain, tag_email_candidates, tag_emails_sent_today, complete_tag_email, notify_photo_tag,
-- upload_burst_count, enforce_upload_burst, glance_photos.
--
-- NOT HERE. rls_auto_enable() is not defined by this repository (it is the function Supabase documents for turning
-- row level security on for new tables), so it is not touched. The database-level privilege setting is a separate
-- decision and is not changed here.
--
-- A GUARD stands behind this: packages/core/src/definer-search-path-guard.integration.test.ts fails CI for any security
-- definer function whose search_path is not empty (or ending in pg_temp), now or in a later migration.
--
-- Safe to run twice. Undo with supabase/rollbacks/20261218230000_harden_definer_search_path.down.sql.

create or replace function public.vouching_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select enabled from public.app_flags where key = 'vouching'), true);
$$;

create or replace function public.captain_review_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select enabled from public.app_flags where key = 'captain_review'), false);
$$;

create or replace function public.is_vouched()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and (status = 'vouched' or not public.vouching_enabled())
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'vouched' and role = 'admin'
  );
$$;

create or replace function public.vouch_for(subject uuid, ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject_number text;
  subject_status public.profile_status;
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
    select 1 from public.profiles where id = auth.uid() and status = 'vouched'
  ) then
    raise exception 'only a vouched alumnus can vouch';
  end if;

  select school_number, status into subject_number, subject_status
  from public.profiles where id = subject;
  if subject_number is null then
    raise exception 'profile not found';
  end if;
  if subject_status = 'vouched' then
    raise exception 'already vouched';
  end if;

  insert into public.vouches (subject_id, vouched_by, school_number, ip_hash)
  values (subject, auth.uid(), subject_number, ip_hash);

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set status = 'vouched' where id = subject and status = 'pending';
end;
$$;

create or replace function public.promote_founder(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles
  set status = 'vouched', role = 'admin'
  where id = target;
  if not found then
    raise exception 'profile not found';
  end if;
end;
$$;

create or replace function public.appoint_captain(target uuid, year integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous uuid;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if year < 1961 or year > extract(year from now())::int + 1 then
    raise exception 'invalid year';
  end if;
  if not exists (
    select 1 from public.profiles where id = target and status = 'vouched'
  ) then
    raise exception 'captain must be a vouched alumnus';
  end if;

  select profile_id into previous from public.batch_captains where passout_year = year;

  insert into public.batch_captains (passout_year, profile_id, appointed_by)
  values (year, target, auth.uid())
  on conflict (passout_year) do update
    set profile_id = excluded.profile_id,
        appointed_by = excluded.appointed_by,
        created_at = now();

  perform set_config('ajinkyans.privileged', '1', true);
  update public.profiles set role = 'captain' where id = target and role = 'alumnus';

  if previous is not null and previous <> target then
    update public.profiles
    set role = 'alumnus'
    where id = previous
      and role = 'captain'
      and not exists (select 1 from public.batch_captains where profile_id = previous);
  end if;
end;
$$;

create or replace function public.tag_email_candidates(p_photo_id uuid)
returns table (
  notification_id uuid,
  to_email text,
  school_number text,
  photo_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, u.email::text, n.school_number, n.photo_id
  from public.notifications n
  join auth.users u on u.id = n.user_id
  where n.photo_id = p_photo_id
    and n.actor_id = auth.uid()
    and n.kind = 'photo_tag'
    and n.email_status = 'pending';
$$;

create or replace function public.tag_emails_sent_today()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.notifications
  where actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= public.utc_day_start();
$$;

create or replace function public.complete_tag_email(notification_id uuid, status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if status not in ('sent', 'skipped', 'failed') then
    raise exception 'invalid email status';
  end if;
  update public.notifications
  set email_status = status
  where id = notification_id
    and actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'pending';
end;
$$;

create or replace function public.notify_photo_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, photo_id, school_number, actor_id, email_status)
  select p.id, 'photo_tag', new.photo_id, new.school_number, new.created_by, 'pending'
  from public.profiles p
  where p.school_number = new.school_number
    and p.id <> new.created_by;
  return new;
end;
$$;

create or replace function public.upload_burst_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.photos
  where uploader_id = auth.uid()
    and created_at >= now() - interval '10 minutes';
$$;

create or replace function public.enforce_upload_burst()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uploads integer;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-upload-burst'), hashtext(new.uploader_id::text));
  select count(*)::integer into uploads
  from public.photos
  where uploader_id = new.uploader_id
    and created_at >= now() - interval '10 minutes';
  if uploads >= 40 then
    raise exception 'upload burst limit reached' using errcode = 'P4290';
  end if;
  return new;
end;
$$;

create or replace function public.glance_photos(
  p_token_hash text,
  p_cursor_capture_on date default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    uploader.school_number,
    p.capture_year,
    p.capture_on,
    p.decade,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.created_at,
    coalesce(
      (
        select array_agg(tagged.username order by tagged.username)
        from public.photo_tags t
        join public.profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    ) as tagged_usernames
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  where exists (
    select 1 from public.archive_glance g where g.token_hash = p_token_hash
  )
    and p.deleted_at is null
    and p.moderation_status = 'clear'
    and (
      p_cursor_id is null
      or (
        p_cursor_capture_on is not null
        and (
          p.capture_on > p_cursor_capture_on
          or (
            p.capture_on = p_cursor_capture_on
            and (
              p.created_at > p_cursor_created_at
              or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
            )
          )
          or p.capture_on is null
        )
      )
      or (
        p_cursor_capture_on is null
        and p.capture_on is null
        and (
          p.created_at > p_cursor_created_at
          or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
        )
      )
    )
  order by p.capture_on asc nulls last, p.created_at asc, p.id asc
  limit least(coalesce(p_limit, 24), 48);
$$;
