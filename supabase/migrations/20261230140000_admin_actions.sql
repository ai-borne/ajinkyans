-- A record of what admins do: who, what, on which item, and when.
--
-- WHAT CHANGES.
--   admin_actions                 a new table, one line for each thing done (ADMIN_ACTIONS in packages/core/src/constants.ts): a held
--                                 photograph released, a photograph or a post taken down, reports decided either way, an admin added, the
--                                 vouching switch turned. A line holds ids alone: no name, email, caption or address.
--   who_acts()                    how the one acting reached the database: an admin through the app, the server, or by hand.
--   note_photo_action(), note_post_action(), note_report_action(), note_new_admin(), note_vouching_switch()
--                                 trigger functions that write the lines, whichever way the thing was done. One press is one line: what
--                                 a decision or a removal brings about is not written again. A member's own removal, an admin's of their
--                                 own photograph, and the automatic check are no admin's doing and leave no line.
--   guard_admin_actions()         a trigger function: a line is never changed, and never deleted before it is ADMIN_RECORD_DAYS old, by
--                                 anybody. The one thing that may change is that a member's id is emptied once their account is gone.
--   forget_old_admin_actions()    deletes lines that are that old, at most 1,000 at a time. For the server alone, once a day.
--
-- WHO MAY READ IT. Admins, by a row rule. Nobody may add, change or delete a line through the API. docs/runbooks/admin-actions.md has the
-- query.
--
-- WHAT DOES NOT CHANGE. No row, and no right, row rule or other function that is there today.
--
-- APPLY ORDER. After 20261230130000_one_space_in_names.sql. Run supabase/checks/20261230140000_admin_actions.pre.sql, then this file in
-- one go in the SQL editor, then supabase/checks/20261230140000_admin_actions.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Apply it before the app is deployed: the new app's daily job asks for it. The app before it does not notice.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261230140000_admin_actions.down.sql.

create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  happened_at timestamptz not null default now(),
  action text not null,
  done_by text not null,
  admin_id uuid references public.profiles (id) on delete set null,
  item_id uuid,
  member_id uuid references public.profiles (id) on delete set null,
  constraint admin_actions_action check (action in (
    'photo_released', 'photo_removed', 'post_removed', 'report_kept', 'report_removed', 'admin_added', 'vouching_on', 'vouching_off'
  )),
  constraint admin_actions_done_by check (done_by in ('admin', 'server', 'by_hand'))
);
create index if not exists admin_actions_happened_at_idx on public.admin_actions (happened_at);
create index if not exists admin_actions_admin_idx on public.admin_actions (admin_id) where admin_id is not null;
create index if not exists admin_actions_member_idx on public.admin_actions (member_id) where member_id is not null;

alter table public.admin_actions enable row level security;
revoke all on table public.admin_actions from public, anon, authenticated, service_role;
revoke all on sequence public.admin_actions_id_seq from public, anon, authenticated, service_role;
grant select on table public.admin_actions to authenticated;
drop policy if exists admin_actions_select on public.admin_actions;
create policy admin_actions_select on public.admin_actions
for select to authenticated
using ((select public.is_admin()));

-- The role is the one the request came in with; a function that runs as its owner does not change it.
create or replace function public.who_acts()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case coalesce(current_setting('role', true), 'none')
    when 'authenticated' then 'admin'
    when 'service_role' then 'server'
    else 'by_hand'
  end;
$$;

create or replace function public.note_photo_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who constant text := public.who_acts();
begin
  -- Part of a decision about reports, which has its own line.
  if exists (select 1 from public.photo_reports r where r.photo_id = new.id and r.resolved_at = now()) then
    return null;
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    -- Its own member's removal, or part of a post's, which has its own line.
    if new.deleted_by is not distinct from new.uploader_id
      or exists (select 1 from public.posts o where o.id = new.post_id and o.deleted_at is not null) then
      return null;
    end if;
    insert into public.admin_actions (action, done_by, admin_id, item_id) values ('photo_removed', v_who, (select auth.uid()), new.id);
  elsif old.moderation_status <> 'clear' and new.moderation_status = 'clear' and v_who <> 'server' then
    insert into public.admin_actions (action, done_by, admin_id, item_id) values ('photo_released', v_who, (select auth.uid()), new.id);
  end if;
  return null;
end;
$$;

create or replace function public.note_post_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A post whose last photograph was just taken down goes with it, and the photograph has the line.
  if new.deleted_by is not distinct from new.uploader_id
    or exists (select 1 from public.photos p where p.post_id = new.id and p.deleted_at = new.deleted_at) then
    return null;
  end if;
  insert into public.admin_actions (action, done_by, admin_id, item_id) values ('post_removed', public.who_acts(), (select auth.uid()), new.id);
  return null;
end;
$$;

create or replace function public.note_report_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_actions (action, done_by, admin_id, item_id)
  select distinct case n.resolution when 'remove' then 'report_removed' else 'report_kept' end, public.who_acts(), (select auth.uid()), n.photo_id
  from new_rows n join old_rows o on o.id = n.id
  where o.resolved_at is null and n.resolved_at is not null;
  return null;
end;
$$;

create or replace function public.note_new_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.role = 'admin' then
    return null;
  end if;
  insert into public.admin_actions (action, done_by, admin_id, member_id) values ('admin_added', public.who_acts(), (select auth.uid()), new.id);
  return null;
end;
$$;

-- With no switch at all vouching counts as on, as in vouching_enabled().
create or replace function public.note_vouching_switch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was boolean := true;
  v_is boolean := true;
begin
  if tg_op <> 'INSERT' and old.key = 'vouching' then
    v_was := old.enabled;
  end if;
  if tg_op <> 'DELETE' and new.key = 'vouching' then
    v_is := new.enabled;
  end if;
  if v_was is distinct from v_is then
    insert into public.admin_actions (action, done_by, admin_id)
    values (case when v_is then 'vouching_on' else 'vouching_off' end, public.who_acts(), (select auth.uid()));
  end if;
  return null;
end;
$$;

create or replace function public.guard_admin_actions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and old.happened_at < now() - interval '365 days' then
    return old;
  end if;
  if tg_op = 'UPDATE'
    and (new.id, new.happened_at, new.action, new.done_by, new.item_id) is not distinct from (old.id, old.happened_at, old.action, old.done_by, old.item_id)
    and (new.admin_id is not distinct from old.admin_id
      or (new.admin_id is null and not exists (select 1 from public.profiles p where p.id = old.admin_id)))
    and (new.member_id is not distinct from old.member_id
      or (new.member_id is null and not exists (select 1 from public.profiles p where p.id = old.member_id))) then
    return new;
  end if;
  raise exception 'the record of admin actions stays as it was written' using errcode = '42501';
end;
$$;

create or replace function public.forget_old_admin_actions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gone integer;
begin
  delete from public.admin_actions
  where id in (select a.id from public.admin_actions a where a.happened_at < now() - interval '365 days' order by a.happened_at limit 1000);
  get diagnostics v_gone = row_count;
  return v_gone;
end;
$$;

revoke all on function public.who_acts() from public, anon, authenticated, service_role;
revoke all on function public.note_photo_action() from public, anon, authenticated, service_role;
revoke all on function public.note_post_action() from public, anon, authenticated, service_role;
revoke all on function public.note_report_action() from public, anon, authenticated, service_role;
revoke all on function public.note_new_admin() from public, anon, authenticated, service_role;
revoke all on function public.note_vouching_switch() from public, anon, authenticated, service_role;
revoke all on function public.guard_admin_actions() from public, anon, authenticated, service_role;
revoke all on function public.forget_old_admin_actions() from public, anon, authenticated, service_role;
grant execute on function public.forget_old_admin_actions() to service_role;

-- Its name comes before photos_leave_post, so a post is still there when its last photograph is written down.
drop trigger if exists photos_admin_record on public.photos;
create trigger photos_admin_record
after update of deleted_at, moderation_status on public.photos
for each row execute function public.note_photo_action();

drop trigger if exists posts_admin_record on public.posts;
create trigger posts_admin_record
after update of deleted_at on public.posts
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function public.note_post_action();

drop trigger if exists photo_reports_admin_record on public.photo_reports;
create trigger photo_reports_admin_record
after update on public.photo_reports
referencing old table as old_rows new table as new_rows
for each statement execute function public.note_report_action();

drop trigger if exists profiles_admin_record on public.profiles;
create trigger profiles_admin_record
after insert or update of role on public.profiles
for each row when (new.role = 'admin')
execute function public.note_new_admin();

drop trigger if exists app_flags_admin_record on public.app_flags;
create trigger app_flags_admin_record
after insert or update or delete on public.app_flags
for each row execute function public.note_vouching_switch();

drop trigger if exists admin_actions_guard on public.admin_actions;
create trigger admin_actions_guard
before update or delete on public.admin_actions
for each row execute function public.guard_admin_actions();
drop trigger if exists admin_actions_guard_all on public.admin_actions;
create trigger admin_actions_guard_all
before truncate on public.admin_actions
for each statement execute function public.guard_admin_actions();
