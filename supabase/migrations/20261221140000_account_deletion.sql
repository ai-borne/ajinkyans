-- Phase 14 of docs/plans/social-redesign.md: account deletion (database only; the "Delete my account" sheet and the
-- storage clean-up come in Phase 15).
--
-- WHY. Both app stores require that a member can delete their own account. Today several tables point at profiles with
-- no rule for what happens when a profile goes, so Supabase's sign-in service cannot delete the auth user at all.
-- Sunil's answer 7: a deleted member's photographs go with them.
--
-- WHAT CHANGES. One rule per reference to a member (public.profiles):
--   photos.uploader_id        on delete cascade: the member's photographs go, held and removed ones too, and with them
--                             everything that already goes with a photograph: tags, likes, reports, holds and notices,
--                             other members' included.
--   photos.deleted_by         on delete set null: a photograph they removed stays removed, without a remover.
--   photo_tags.created_by     may be empty now; on delete set null: a tag they made on someone else's photograph stays.
--   vouches.vouched_by        may be empty now; on delete set null: a member they vouched for keeps their place.
--   retired_batch_captains    dropped (kept since Phase 4 only for that phase's rollback, which from here on cannot run;
--                             the Phase 4 pre-check's KEEP rows and this pre-check's SAVE row are the record).
--   guard_account_deletion()  new trigger, before a profile is deleted (security definer, empty search_path; nobody may
--                             call it). The last admin cannot delete their account (error P4030, nothing changes). The
--                             whole-archive family link never outlives its maker: it moves to another admin and ends at
--                             once (its end may only move earlier), or goes if no admin is left. A transaction lock means
--                             two admins leaving together cannot both pass.
--   other_admin(uuid)         new private helper (runs as the caller, empty search_path; nobody may call it): an admin
--                             other than the one given, or null. The guard and the preview both read it.
--   account_deletion_preview()  new (security definer, empty search_path, takes nothing): for the signed-in member only,
--                             how many of their own photographs (not removed ones), likes they gave and live family links
--                             will go, and whether they are the last admin. For members only: not visitors, not the server.
--                             It runs as its owner because members hold no right on share_links (only the server reads
--                             them), and it reads nothing but auth.uid()'s own rows.
-- Already right, so not touched: photo_likes, photo_reports.reporter_id, member_blocks, share_links (cascade, Phases 6, 8
-- and 10), photo_reports.resolved_by (set null), notifications.user_id, vouches.subject_id, and notifications.actor_id,
-- which Phase 6 already made cascade: a notice naming a member who left goes with them, so the bell never shows one.
-- archive_glance.created_by keeps its rule; the guard moves the row first.
--
-- WHAT DOES NOT CHANGE. No row is touched. No right on any table, column or sequence: Supabase's default rights on the
-- three new functions are revoked first, then only the preview is granted, to authenticated. Nothing here deletes anyone:
-- only Supabase's sign-in service deletes an auth user (Phase 15's server asks it to, for the signed-in member only).
--
-- APPLY ORDER. After 20261221120000_public_counts.sql. Run supabase/checks/20261221140000_account_deletion.pre.sql and
-- keep its SAVE row (who was captain), then this file in one go in the SQL editor, then
-- supabase/checks/20261221140000_account_deletion.post.sql: every row ok, and the KEEP rows equal the pre-check's. Nothing
-- in the app calls the preview yet, so the PR may merge before or after; Phase 15 needs this applied first. Safe to run
-- twice. Undo: supabase/rollbacks/20261221140000_account_deletion.down.sql (it refuses once a deletion has left a tag or
-- a vouch without its member, and it cannot bring back retired_batch_captains).

alter table public.photos
  drop constraint if exists photos_uploader_id_fkey,
  add constraint photos_uploader_id_fkey foreign key (uploader_id) references public.profiles (id) on delete cascade;

alter table public.photos
  drop constraint if exists photos_deleted_by_fkey,
  add constraint photos_deleted_by_fkey foreign key (deleted_by) references public.profiles (id) on delete set null;

alter table public.photo_tags
  alter column created_by drop not null,
  drop constraint if exists photo_tags_created_by_fkey,
  add constraint photo_tags_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.vouches
  alter column vouched_by drop not null,
  drop constraint if exists vouches_vouched_by_fkey,
  add constraint vouches_vouched_by_fkey foreign key (vouched_by) references public.profiles (id) on delete set null;

drop table if exists public.retired_batch_captains;

create or replace function public.other_admin(p_profile uuid)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id from public.profiles p
  where p.role = 'admin' and p.id is distinct from p_profile
  order by p.created_at, p.id
  limit 1;
$$;

revoke all on function public.other_admin(uuid) from public, anon, authenticated, service_role;

create or replace function public.guard_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heir uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-admins'));
  v_heir := public.other_admin(old.id);
  if old.role = 'admin' and v_heir is null then
    raise exception 'the last admin cannot delete their account' using errcode = 'P4030';
  end if;
  if v_heir is null then
    delete from public.archive_glance where created_by = old.id;
  else
    update public.archive_glance set created_by = v_heir, expires_at = least(expires_at, now()) where created_by = old.id;
  end if;
  return old;
end;
$$;

revoke all on function public.guard_account_deletion() from public, anon, authenticated, service_role;

drop trigger if exists profiles_account_deletion on public.profiles;
create trigger profiles_account_deletion
before delete on public.profiles
for each row execute function public.guard_account_deletion();

create or replace function public.account_deletion_preview()
returns table (photographs integer, likes integer, links integer, last_admin boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.photos p where p.uploader_id = me.id and p.deleted_at is null),
    (select count(*)::integer from public.photo_likes l where l.profile_id = me.id),
    (select count(*)::integer from public.share_links s
      where s.created_by = me.id and s.revoked_at is null and s.expires_at > now()),
    coalesce((select pr.role = 'admin' and public.other_admin(pr.id) is null from public.profiles pr where pr.id = me.id), false)
  from (select (select auth.uid()) as id) me
  where me.id is not null;
$$;

revoke all on function public.account_deletion_preview() from public, anon, authenticated, service_role;
grant execute on function public.account_deletion_preview() to authenticated;
