-- Phase 6 of docs/plans/social-redesign.md: members like a photograph and see how many likes it has, and the uploader
-- gets a notice in the bell when someone likes theirs. No comments.
--
-- WHAT CHANGES.
--   photo_likes   new. One row per member per photograph (photo_id, profile_id, created_at). Row security on and forced.
--                 A member reads only their own likes; likes only as themselves (profile_id is filled in from the
--                 session, and members may write only photo_id), only while vouched, only a photograph they can read
--                 that is clear and not removed; and removes only their own. No updates. Nothing for anon.
--                 Likes go with their photograph or their member (on delete cascade).
--   photo_like_summary(uuid[])  new, security definer, empty search_path. For at most 48 ids (one page) it returns
--                 photo_id, like_count and liked_by_me, only for photographs the caller can read (can_read_photo).
--                 It never says who liked. Granted to authenticated only.
--   notify_photo_like  new trigger function (security definer, empty search_path), after a like is added: a
--                 'photo_like' notice for the photograph's uploader, naming the liker as actor, unless they liked
--                 their own. No email status, so the tag email sender (which reads only 'photo_tag') never sends it.
--   notifications_photo_like_once_idx  new unique rule: at most one like notice per uploader, liker and photograph,
--                 so like, unlike and like again never sends a second one.
--   notifications_actor_id_fkey  now on delete cascade: when a member's account goes, the notices that name them go
--                 too (today such a notice stops the account being removed at all).
--
-- WHAT DOES NOT CHANGE. No existing row is touched. photos, photo_tags, feed_photos, search_photos, can_read_photo and
-- the notifications row rules stay as they are. Members still cannot write notices.
--
-- APPLY ORDER. Merge and deploy the app from this PR first (it shows only the notice kinds it can word, so a like notice
-- never appears as a tag). Then run supabase/checks/20261219160000_photo_likes.pre.sql, this file in one go in the SQL
-- editor, then the post-check. Safe to run twice.
-- Undo: supabase/rollbacks/20261219160000_photo_likes.down.sql (the app from this PR works with or without it).

create table if not exists public.photo_likes (
  photo_id uuid not null references public.photos (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, profile_id)
);

create index if not exists photo_likes_photo_id_idx on public.photo_likes (photo_id);

alter table public.photo_likes enable row level security;
alter table public.photo_likes force row level security;

drop policy if exists photo_likes_select on public.photo_likes;
create policy photo_likes_select on public.photo_likes
for select to authenticated
using (profile_id = (select auth.uid()));

drop policy if exists photo_likes_insert on public.photo_likes;
create policy photo_likes_insert on public.photo_likes
for insert to authenticated
with check (
  profile_id = (select auth.uid())
  and (select public.is_vouched())
  and exists (
    select 1 from public.photos p
    where p.id = photo_id
      and p.moderation_status = 'clear'
      and p.deleted_at is null
      and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
  )
);

drop policy if exists photo_likes_delete on public.photo_likes;
create policy photo_likes_delete on public.photo_likes
for delete to authenticated
using (profile_id = (select auth.uid()));

revoke all on public.photo_likes from public, anon, authenticated, service_role;
grant select (photo_id, profile_id, created_at) on public.photo_likes to authenticated;
grant insert (photo_id) on public.photo_likes to authenticated;
grant delete on public.photo_likes to authenticated;

create or replace function public.photo_like_summary(p_photo_ids uuid[])
returns table (photo_id uuid, like_count integer, liked_by_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_photo_ids is null or cardinality(p_photo_ids) > 48 then
    raise exception 'photo_like_summary: at most 48 photographs at a time' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    count(l.profile_id)::integer,
    coalesce(bool_or(l.profile_id = (select auth.uid())), false)
  from public.photos p
  left join public.photo_likes l on l.photo_id = p.id
  where p.id = any(p_photo_ids)
    and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
  group by p.id;
end;
$$;

revoke all on function public.photo_like_summary(uuid[]) from public, anon, service_role;
grant execute on function public.photo_like_summary(uuid[]) to authenticated;

create unique index if not exists notifications_photo_like_once_idx
on public.notifications (user_id, actor_id, photo_id)
where kind = 'photo_like';

create or replace function public.notify_photo_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, photo_id, actor_id)
  select p.uploader_id, 'photo_like', new.photo_id, new.profile_id
  from public.photos p
  where p.id = new.photo_id
    and p.uploader_id <> new.profile_id
  on conflict (user_id, actor_id, photo_id) where kind = 'photo_like' do nothing;
  return null;
end;
$$;

revoke all on function public.notify_photo_like() from public, anon, authenticated, service_role;

drop trigger if exists photo_likes_notify on public.photo_likes;
create trigger photo_likes_notify
after insert on public.photo_likes
for each row execute function public.notify_photo_like();

alter table public.notifications
  drop constraint if exists notifications_actor_id_fkey,
  add constraint notifications_actor_id_fkey foreign key (actor_id) references public.profiles (id) on delete cascade;
