-- Undo 20261221140000_account_deletion.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back to before Phase 15 first: from then on "Delete my account" relies on these rules.
--
-- It puts back every old rule on the references to a member (photos.uploader_id, photos.deleted_by, photo_tags.created_by
-- and vouches.vouched_by refuse a deletion again; a tag and a vouch need their member again) and drops the guard, its
-- trigger, the helper and the preview. No row and no right on any table is touched. Safe to run twice.
--
-- IT REFUSES, CHANGING NOTHING, once an account deletion has left a tag or a vouch without its member: the old rules
-- cannot hold such a row, and this file will not guess a member for it. It says how many rows, and stops.
--
-- IT CANNOT BRING BACK retired_batch_captains: the migration dropped it, and with it the Phase 4 rollback. Who was
-- captain is in the SAVE row of this phase's pre-check and the KEEP rows of the Phase 4 pre-check.

do $$
declare
  v_orphans integer;
begin
  select (select count(*) from public.photo_tags where created_by is null)
       + (select count(*) from public.vouches where vouched_by is null)
    into v_orphans;
  if v_orphans > 0 then
    raise exception 'account_deletion rollback: % tag(s) or vouch(es) lost their member when an account was deleted; the old rules cannot hold them, so nothing was changed', v_orphans;
  end if;

  alter table public.photos
    drop constraint if exists photos_uploader_id_fkey,
    add constraint photos_uploader_id_fkey foreign key (uploader_id) references public.profiles (id);
  alter table public.photos
    drop constraint if exists photos_deleted_by_fkey,
    add constraint photos_deleted_by_fkey foreign key (deleted_by) references public.profiles (id);
  alter table public.photo_tags
    drop constraint if exists photo_tags_created_by_fkey,
    add constraint photo_tags_created_by_fkey foreign key (created_by) references public.profiles (id),
    alter column created_by set not null;
  alter table public.vouches
    drop constraint if exists vouches_vouched_by_fkey,
    add constraint vouches_vouched_by_fkey foreign key (vouched_by) references public.profiles (id),
    alter column vouched_by set not null;

  drop trigger if exists profiles_account_deletion on public.profiles;
  drop function if exists public.guard_account_deletion();
  drop function if exists public.account_deletion_preview();
  drop function if exists public.other_admin(uuid);

  raise notice 'account_deletion rollback: done. retired_batch_captains cannot be brought back; the pre-check SAVE row is the record';
end;
$$;
