-- Undo 20261219160000_photo_likes.sql. Not a migration: the Supabase CLI never applies this folder.
--
-- Run it by hand, in one go. The app from the Phase 6 PR works with or without likes, so it need not be rolled back
-- first; an app from Phase 7 on reads likes and must be rolled back to Phase 6's first. It drops the trigger, the like
-- notice rule and every 'photo_like' notice, the summary function, then the table and every like in it, and puts the
-- notice actor rule back to no cascade. Photographs, tags and tag notices are not touched. Safe to run twice.

drop trigger if exists photo_likes_notify on public.photo_likes;
drop function if exists public.notify_photo_like();
drop index if exists public.notifications_photo_like_once_idx;
delete from public.notifications where kind = 'photo_like';
drop function if exists public.photo_like_summary(uuid[]);
drop table if exists public.photo_likes;

alter table public.notifications
  drop constraint if exists notifications_actor_id_fkey,
  add constraint notifications_actor_id_fkey foreign key (actor_id) references public.profiles (id);
