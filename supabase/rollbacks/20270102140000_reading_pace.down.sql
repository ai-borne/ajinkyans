-- Undo 20270102140000_reading_pace.sql. Not a migration: the Supabase CLI never applies this folder.
-- The app that asks for the counts reports each hour that it could not; the rest of it goes on. The counts of the present hour are lost.
-- Safe to run twice.

alter policy profiles_select on public.profiles
using (id = auth.uid() or public.is_vouched());
alter policy photo_tags_select on public.photo_tags
using (public.is_vouched());

create or replace function public.held_photos()
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  moderation_status public.moderation_status,
  created_at timestamptz,
  updated_at timestamptz,
  width integer,
  height integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    p.capture_year,
    p.capture_on,
    p.batch_year,
    p.house,
    p.occasion,
    o.caption,
    p.moderation_status,
    p.created_at,
    p.updated_at,
    p.width,
    p.height
  from public.photos p
  join public.profiles uploader on uploader.id = p.uploader_id
  left join public.posts o on o.id = p.post_id
  where p.deleted_at is null
    and p.moderation_status <> 'clear'
    and (select public.is_vouched())
    and (select public.is_admin())
  order by p.created_at asc, p.id asc;
$$;

do $$
declare
  v_reader regprocedure;
begin
  for v_reader in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('blocked_members', 'feed_photos', 'feed_posts', 'held_photos', 'notices_page')
  loop
    execute format('alter function %s stable', v_reader);
  end loop;
end;
$$;
drop function if exists public.unusual_activity();
drop function if exists public.pending_members(text, timestamptz, uuid, integer);
drop function if exists public.may_read_members();
drop table if exists public.reading_pace;
drop index if exists public.profiles_pending_idx;

notify pgrst, 'reload schema';
