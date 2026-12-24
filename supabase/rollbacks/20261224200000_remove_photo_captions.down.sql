-- Undo 20261224200000_remove_photo_captions.sql. Not a migration: the Supabase CLI never applies this folder.
-- It puts back the photograph's caption column with its length rule and rights, filled from each photograph's post, the family
-- link's old list, and the trigger as it was. No picture's address changes. Safe to run twice. Run it before going back to an app
-- from before posts, and before 20261224120000_posts.down.sql.

alter table public.photos add column if not exists occasion_note text;
alter table public.photos
  drop constraint if exists photos_occasion_note,
  add constraint photos_occasion_note check (occasion_note is null or char_length(occasion_note) <= 160);
grant select (occasion_note), insert (occasion_note) on table public.photos to authenticated;

alter table public.photos disable trigger photos_touch_updated_at;
update public.photos p set occasion_note = o.caption
from public.posts o
where o.id = p.post_id and p.occasion_note is null and o.caption is not null;
alter table public.photos enable trigger photos_touch_updated_at;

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
    insert into public.posts (uploader_id, caption, batch_year, house, occasion, created_at)
    values (new.uploader_id, nullif(btrim(new.occasion_note), ''), new.batch_year, new.house, new.occasion, new.created_at)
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
  new.occasion_note := null;
  return new;
end;
$$;

create or replace function public.shared_photos(
  p_token_hash text,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_username text,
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
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 48 then
    raise exception 'shared_photos: limit must be between 1 and 48' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'shared_photos: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    uploader.username,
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
    )
  from public.share_link_photos(p_token_hash) p
  join public.profiles uploader on uploader.id = p.uploader_id
  where p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id)
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;

revoke all on function public.shared_photos(text, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.shared_photos(text, timestamptz, uuid, integer) to service_role;
