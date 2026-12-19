-- Phase 8 of docs/plans/social-redesign.md: reports, the auto-hold, and blocks (database only; nothing changes on screen).
-- SRP: one change, applied or undone as one unit, because the read rule, the notice rule and the tables they read must
-- arrive together; splitting it would leave a read rule naming a table that is not there yet.
--
-- WHY. Sunil's decision 10 (members can report a photograph and block a member; the App Store asks for both) and his
-- answer 5: a photograph goes back to held once 3 different members have reported it, until an admin looks.
--
-- WHAT CHANGES.
--   report_reason       new type: not from the school, offensive, privacy, other.
--   photo_reports       new. One row per report. A vouched member reports a photograph they can read and did not upload,
--                       as themselves (reporter_id is filled in from the session; members may write only photo_id, reason
--                       and a note of at most 200 characters). One open report per member per photograph. Only admins
--                       read reports. Nobody changes or deletes one except through resolve_photo_report.
--   enforce_report_cap  new trigger function: at most 10 reports per member per UTC day.
--   note_photo_report   new trigger function, after each report: on a photograph's first open report every admin gets a
--                       report notice; once 3 different members have an open report on a clear photograph it is set held
--                       (quarantined), recorded in photo_report_holds, and every admin gets a held notice. Neither notice
--                       names the reporter (no actor) and neither is ever emailed (no email status).
--   photo_report_holds  new. Which photographs reports held. Admins may read it; only the functions above write it.
--   resolve_photo_report(uuid, boolean)  new, admins only: closes every open report on the photograph. Keep sets it
--                       clear again only if reports held it; Remove calls remove_photo. Reports after a Keep count from 0.
--   member_blocks       new. A vouched member blocks another (not themselves); each member reads, adds and removes only
--                       their own blocks, so nobody can learn who blocked them. Blocks go with either member's account.
--   can_read_photo      adds one clause: not uploaded by someone the caller has blocked. The photos rule, feed_photos,
--                       the image route, likes and the like summary all ask it, so a block hides them everywhere at once.
--   notifications_select  also hides every notice whose actor the member has blocked.
--   search_photos and photos_capture_order_idx  dropped: unused since Phase 5's app is deployed.
--
-- WHAT DOES NOT CHANGE. No existing row is touched. Likes, tags, uploads, the family link and held_photos are as they
-- were. Members still cannot write notices. Admins and uploaders read what they read before, less what they block.
--
-- APPLY ORDER. Sunil confirms Phase 5's app (which calls feed_photos, not search_photos) is the one deployed. Then run
-- supabase/checks/20261219180000_reports_and_blocks.pre.sql, this file in one go in the SQL editor, then the post-check.
-- Nothing on screen changes, so the PR may merge before or after. Safe to run twice.
-- Undo: supabase/rollbacks/20261219180000_reports_and_blocks.down.sql (an app from Phase 9 on must be rolled back first).

do $$
begin
  if to_regtype('public.report_reason') is null then
    create type public.report_reason as enum ('not_from_school', 'offensive', 'privacy', 'other');
  end if;
end;
$$;

-- Blocks come first: the read rule below names this table.
create table if not exists public.member_blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint member_blocks_not_self check (blocker_id <> blocked_id)
);

create index if not exists member_blocks_blocked_idx on public.member_blocks (blocked_id);

alter table public.member_blocks enable row level security;
alter table public.member_blocks force row level security;

drop policy if exists member_blocks_select on public.member_blocks;
create policy member_blocks_select on public.member_blocks
for select to authenticated
using (blocker_id = (select auth.uid()));

drop policy if exists member_blocks_insert on public.member_blocks;
create policy member_blocks_insert on public.member_blocks
for insert to authenticated
with check (blocker_id = (select auth.uid()) and (select public.is_vouched()));

drop policy if exists member_blocks_delete on public.member_blocks;
create policy member_blocks_delete on public.member_blocks
for delete to authenticated
using (blocker_id = (select auth.uid()));

revoke all on public.member_blocks from public, anon, authenticated, service_role;
grant select (blocker_id, blocked_id, created_at) on public.member_blocks to authenticated;
grant insert (blocked_id) on public.member_blocks to authenticated;
grant delete on public.member_blocks to authenticated;

-- The one read rule: Phase 4's, and not uploaded by someone the caller has blocked.
create or replace function public.can_read_photo(
  p_uploader uuid,
  p_status public.moderation_status,
  p_deleted timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_deleted is null
    and (select public.is_vouched())
    and (
      p_status = 'clear'
      or p_uploader = (select auth.uid())
      or (select public.is_admin())
    )
    and not exists (
      select 1 from public.member_blocks b
      where b.blocker_id = (select auth.uid()) and b.blocked_id = p_uploader
    );
$$;

alter policy notifications_select on public.notifications
using (
  user_id = (select auth.uid())
  and not exists (
    select 1 from public.member_blocks b
    where b.blocker_id = (select auth.uid()) and b.blocked_id = actor_id
  )
);

drop function if exists public.search_photos(integer, integer, public.photo_house, public.occasion, text, date, timestamptz, uuid, integer);
drop index if exists public.photos_capture_order_idx;

create table if not exists public.photo_reports (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason public.report_reason not null,
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution text,
  constraint photo_reports_note check (note is null or char_length(note) <= 200),
  constraint photo_reports_resolution check (resolution is null or resolution in ('keep', 'remove')),
  constraint photo_reports_resolved check ((resolved_at is null) = (resolution is null))
);

create unique index if not exists photo_reports_open_once_idx
on public.photo_reports (photo_id, reporter_id)
where resolved_at is null;
create index if not exists photo_reports_photo_idx on public.photo_reports (photo_id);
create index if not exists photo_reports_reporter_day_idx on public.photo_reports (reporter_id, created_at desc);

alter table public.photo_reports enable row level security;
alter table public.photo_reports force row level security;

drop policy if exists photo_reports_select on public.photo_reports;
create policy photo_reports_select on public.photo_reports
for select to authenticated
using ((select public.is_admin()));

drop policy if exists photo_reports_insert on public.photo_reports;
create policy photo_reports_insert on public.photo_reports
for insert to authenticated
with check (
  reporter_id = (select auth.uid())
  and (select public.is_vouched())
  and exists (
    select 1 from public.photos p
    where p.id = photo_id
      and p.uploader_id <> (select auth.uid())
      and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
  )
);

revoke all on public.photo_reports from public, anon, authenticated, service_role;
grant select on public.photo_reports to authenticated;
grant insert (photo_id, reason, note) on public.photo_reports to authenticated;

create table if not exists public.photo_report_holds (
  photo_id uuid primary key references public.photos (id) on delete cascade,
  held_at timestamptz not null default now()
);

alter table public.photo_report_holds enable row level security;
alter table public.photo_report_holds force row level security;

drop policy if exists photo_report_holds_select on public.photo_report_holds;
create policy photo_report_holds_select on public.photo_report_holds
for select to authenticated
using ((select public.is_admin()));

revoke all on public.photo_report_holds from public, anon, authenticated, service_role;
grant select on public.photo_report_holds to authenticated;

create or replace function public.enforce_report_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today integer;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-report-cap'), hashtext(new.reporter_id::text));
  select count(*)::integer into v_today
  from public.photo_reports
  where reporter_id = new.reporter_id
    and created_at >= public.utc_day_start();
  if v_today >= 10 then
    raise exception 'daily report limit reached' using errcode = 'P4290';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_report_cap() from public, anon, authenticated, service_role;

drop trigger if exists photo_reports_cap on public.photo_reports;
create trigger photo_reports_cap
before insert on public.photo_reports
for each row execute function public.enforce_report_cap();

create or replace function public.note_photo_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reporters integer;
  v_held uuid;
begin
  -- One report at a time per photograph, so two reports arriving together each count the other.
  perform 1 from public.photos where id = new.photo_id for update;
  select count(distinct reporter_id)::integer into v_reporters
  from public.photo_reports
  where photo_id = new.photo_id and resolved_at is null;

  if v_reporters = 1 then
    insert into public.notifications (user_id, kind, photo_id)
    select pr.id, 'photo_report', new.photo_id
    from public.profiles pr
    where pr.role = 'admin' and pr.status = 'vouched';
  end if;

  if v_reporters >= 3 then
    update public.photos set moderation_status = 'quarantined'
    where id = new.photo_id and moderation_status = 'clear' and deleted_at is null
    returning id into v_held;
    if v_held is not null then
      insert into public.photo_report_holds (photo_id) values (v_held) on conflict (photo_id) do nothing;
      insert into public.notifications (user_id, kind, photo_id)
      select pr.id, 'photo_report_hold', v_held
      from public.profiles pr
      where pr.role = 'admin' and pr.status = 'vouched';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.note_photo_report() from public, anon, authenticated, service_role;

drop trigger if exists photo_reports_note on public.photo_reports;
create trigger photo_reports_note
after insert on public.photo_reports
for each row execute function public.note_photo_report();

create or replace function public.resolve_photo_report(p_photo_id uuid, p_remove boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_resolved integer;
begin
  if v_admin is null or not (select public.is_admin()) then
    raise exception 'Only an admin can resolve reports' using errcode = '42501';
  end if;
  if p_photo_id is null or p_remove is null then
    raise exception 'resolve_photo_report: a photograph and a decision are needed' using errcode = '22023';
  end if;

  perform 1 from public.photos where id = p_photo_id for update;
  update public.photo_reports
  set resolved_at = now(), resolved_by = v_admin, resolution = case when p_remove then 'remove' else 'keep' end
  where photo_id = p_photo_id and resolved_at is null;
  get diagnostics v_resolved = row_count;
  if v_resolved = 0 then
    return 0;
  end if;

  if p_remove then
    perform public.remove_photo(p_photo_id);
  elsif exists (select 1 from public.photo_report_holds h where h.photo_id = p_photo_id) then
    update public.photos set moderation_status = 'clear'
    where id = p_photo_id and moderation_status = 'quarantined';
  end if;
  delete from public.photo_report_holds where photo_id = p_photo_id;
  return v_resolved;
end;
$$;

revoke all on function public.resolve_photo_report(uuid, boolean) from public, anon, service_role;
grant execute on function public.resolve_photo_report(uuid, boolean) to authenticated;
