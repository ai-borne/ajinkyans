-- The end of Phase 8b: a caption is said once, on its post, so the photograph's old copy of it goes.
--
-- APPLY ONLY AFTER THE APP WITH POSTS (#84) IS LIVE. The app before it saves each caption on its photograph and lists a family
-- link's photographs with shared_photos, so it can no longer be rolled back to without undoing this first.
--
-- WHAT CHANGES.
--   public.photos.occasion_note   dropped, with its length rule and its column rights.
--   public.shared_photos(...)     dropped. shared_posts took its place.
--   photo_joins_post()            no longer reads or empties that column. Who may add to which post is as before.
--
-- WHAT DOES NOT CHANGE. No photograph, post, caption, tag, like or link. updated_at does not move (it is the version in every
-- picture's address). It stops, changing nothing, if words are found only on a photograph.
--
-- APPLY ORDER. supabase/checks/20261224200000_remove_photo_captions.pre.sql, this file in one transaction, then
-- supabase/checks/20261224200000_remove_photo_captions.post.sql. Safe to run twice.
-- Undo: supabase/rollbacks/20261224200000_remove_photo_captions.down.sql, which puts every caption back on its photographs.

do $$
begin
  if exists (
    select 1 from public.photos p left join public.posts o on o.id = p.post_id
    where nullif(btrim(to_jsonb(p) ->> 'occasion_note'), '') is not null
      and nullif(btrim(to_jsonb(p) ->> 'occasion_note'), '') is distinct from o.caption
  ) then
    raise exception 'a caption is only on its photograph, so nothing was changed';
  end if;
end;
$$;

create or replace function public.photo_joins_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts;
begin
  if new.post_id is null then
    insert into public.posts (uploader_id, batch_year, house, occasion, created_at)
    values (new.uploader_id, new.batch_year, new.house, new.occasion, new.created_at)
    returning id into new.post_id;
    new.position := 0;
    return new;
  end if;

  -- One photograph at a time per post, so two arriving together cannot both be the last that fits.
  select * into v_post from public.posts where id = new.post_id for update;
  if v_post.uploader_id is distinct from new.uploader_id or v_post.deleted_at is not null then
    raise exception 'this post cannot take the photograph' using errcode = '42501';
  end if;
  if (select count(*) from public.photos p where p.post_id = new.post_id and p.deleted_at is null) >= 20 then
    raise exception 'this post is full' using errcode = 'P4291';
  end if;
  new.batch_year := v_post.batch_year;
  new.house := v_post.house;
  new.occasion := v_post.occasion;
  return new;
end;
$$;

drop function if exists public.shared_photos(text, timestamptz, uuid, integer);
alter table public.photos drop column if exists occasion_note;
