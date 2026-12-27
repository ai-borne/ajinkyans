-- Erase the files of removed photographs after a while (REMOVED_PHOTO_DAYS and TAKEN_DOWN_PHOTO_DAYS in packages/core/src/constants.ts).
--
-- WHY. Removing a photograph hides it from everybody at once. Once a day the app erases the files of those that were removed a while
-- ago. The database says which are due, and remembers which are done.
--
-- WHAT CHANGES.
--   erased_photos                 a new table: which removed photographs have no files any more, and since when. Nobody can read or
--                                 change it through the API. A row goes with its photograph.
--   photos_removed_at_idx         a new index of the removed photographs only, so the list never reads all of them.
--   removed_photo_ids(integer)    the photographs whose files are due, the longest removed first: 7 days after the member who added
--                                 it removed it, 180 days after an admin took it down. At most 500 at a time. For the server alone.
--   note_photos_erased(uuid[])    notes that the files of these are gone. A photograph that is not removed is passed over. For the
--                                 server alone.
--
-- WHAT DOES NOT CHANGE. No photograph, row rule, right or other function. This migration erases nothing itself: that is the app's job,
-- once it is deployed.
--
-- APPLY ORDER. After 20261228120000_sign_in_links.sql. Run supabase/checks/20261229120000_photo_erasure.pre.sql, then this file in one
-- go in the SQL editor, then supabase/checks/20261229120000_photo_erasure.post.sql: every row ok, and the KEEP rows equal the
-- pre-check's. Apply it before the app is deployed: the new app asks for it. The app before it does not notice.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20261229120000_photo_erasure.down.sql.

create table if not exists public.erased_photos (
  photo_id uuid primary key references public.photos (id) on delete cascade,
  erased_at timestamptz not null default now()
);
alter table public.erased_photos enable row level security;
revoke all on table public.erased_photos from public, anon, authenticated, service_role;

create index if not exists photos_removed_at_idx on public.photos (deleted_at) where deleted_at is not null;

create or replace function public.removed_photo_ids(p_limit integer)
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.photos p
  where p.deleted_at < now() - interval '7 days'
    and (p.deleted_by = p.uploader_id or p.deleted_at < now() - interval '180 days')
    and not exists (select 1 from public.erased_photos e where e.photo_id = p.id)
  order by p.deleted_at, p.id
  limit least(greatest(coalesce(p_limit, 0), 0), 500);
$$;

create or replace function public.note_photos_erased(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.erased_photos (photo_id)
  select p.id from public.photos p where p.id = any (p_ids) and p.deleted_at is not null
  on conflict (photo_id) do nothing;
$$;

revoke all on function public.removed_photo_ids(integer) from public, anon, authenticated, service_role;
revoke all on function public.note_photos_erased(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.removed_photo_ids(integer) to service_role;
grant execute on function public.note_photos_erased(uuid[]) to service_role;
