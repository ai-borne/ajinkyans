-- New uploads start pending. Clef-flash moves them to clear or quarantined.
-- Rows that already existed are backfilled to clear. A missing model result stays hidden.
-- can_read_photo is the one visibility predicate for RLS and search_photos.
-- Quarantined objects stay in the private bucket. This is not an object-lifecycle job.

create type moderation_status as enum ('pending', 'clear', 'quarantined', 'rejected');

alter table photos add column moderation_status moderation_status;
update photos set moderation_status = 'clear' where moderation_status is null;
alter table photos alter column moderation_status set default 'pending';
alter table photos alter column moderation_status set not null;

create function can_read_photo(
  p_uploader uuid,
  p_batch integer,
  p_uploader_year integer,
  p_status moderation_status,
  p_deleted timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select p_deleted is null
    and (select is_vouched())
    and (
      p_status = 'clear'
      or p_uploader = (select auth.uid())
      or (select is_admin())
      or exists (
        select 1
        from batch_captains c
        where c.profile_id = (select auth.uid())
          and (
            c.passout_year = p_batch
            or c.passout_year = p_uploader_year
          )
      )
    );
$$;

alter table photos enable row level security;
alter table photos force row level security;

drop policy if exists photos_select on photos;
create policy photos_select on photos
for select to authenticated
using (
  can_read_photo(
    uploader_id,
    batch_year,
    (select passout_year from profiles where id = photos.uploader_id),
    moderation_status,
    deleted_at
  )
);

drop policy if exists photos_insert on photos;
create policy photos_insert on photos
for insert to authenticated
with check (
  uploader_id = (select auth.uid())
  and (select is_vouched())
  and moderation_status = 'pending'
);

drop policy if exists photos_soft_delete on photos;
create policy photos_moderate on photos
for update to authenticated
using (
  deleted_at is null
  and (select is_vouched())
  and (
    (select is_admin())
    or exists (
      select 1
      from batch_captains c
      join profiles uploader on uploader.id = photos.uploader_id
      where c.profile_id = (select auth.uid())
        and (
          c.passout_year = photos.batch_year
          or c.passout_year = uploader.passout_year
        )
    )
  )
)
with check (
  (
    deleted_at is not null
    and deleted_by = (select auth.uid())
  )
  or (
    moderation_status = 'clear'
    and deleted_at is null
  )
);

drop function if exists search_photos(integer, integer, photo_house, occasion, text, timestamptz, uuid, integer);
drop function if exists search_photos(integer, integer, photo_house, occasion, text, date, timestamptz, uuid, integer);

create function search_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house photo_house default null,
  p_occasion occasion default null,
  p_school_number text default null,
  p_cursor_capture_on date default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    uploader.school_number,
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
        from photo_tags t
        join profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    ) as tagged_usernames
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and can_read_photo(p.uploader_id, p.batch_year, uploader.passout_year, p.moderation_status, p.deleted_at)
    and (p_batch is null or p.batch_year = p_batch)
    and (p_decade is null or p.decade = p_decade)
    and (p_house is null or p.house = p_house)
    and (p_occasion is null or p.occasion = p_occasion)
    and (
      p_school_number is null
      or exists (
        select 1 from photo_tags t
        where t.photo_id = p.id and t.school_number = p_school_number
      )
      or uploader.school_number = p_school_number
    )
    and (
      p_cursor_id is null
      or (
        p_cursor_capture_on is not null
        and (
          p.capture_on > p_cursor_capture_on
          or (
            p.capture_on = p_cursor_capture_on
            and (
              p.created_at > p_cursor_created_at
              or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
            )
          )
          or p.capture_on is null
        )
      )
      or (
        p_cursor_capture_on is null
        and p.capture_on is null
        and (
          p.created_at > p_cursor_created_at
          or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
        )
      )
    )
  order by p.capture_on asc nulls last, p.created_at asc, p.id asc
  limit least(coalesce(p_limit, 24), 48);
$$;

create function held_photos()
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  moderation_status moderation_status,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public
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
    p.occasion_note,
    p.moderation_status,
    p.created_at
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and p.moderation_status <> 'clear'
    and (select is_vouched())
    and (
      (select is_admin())
      or exists (
        select 1
        from batch_captains c
        where c.profile_id = (select auth.uid())
          and (
            c.passout_year = p.batch_year
            or c.passout_year = uploader.passout_year
          )
      )
    )
  order by p.created_at asc, p.id asc;
$$;

revoke all on function can_read_photo(uuid, integer, integer, moderation_status, timestamptz) from public, anon;
grant execute on function can_read_photo(uuid, integer, integer, moderation_status, timestamptz) to authenticated;

revoke all on function held_photos() from public, anon;
grant execute on function held_photos() to authenticated;

revoke all on function search_photos(integer, integer, photo_house, occasion, text, date, timestamptz, uuid, integer) from public, anon;
grant execute on function search_photos(integer, integer, photo_house, occasion, text, date, timestamptz, uuid, integer) to authenticated;

grant select (moderation_status) on photos to authenticated;
grant insert (moderation_status) on photos to authenticated;
grant update (moderation_status) on photos to authenticated;

drop index if exists photos_capture_order_idx;
create index photos_capture_order_idx
  on photos (capture_on asc nulls last, created_at asc, id asc)
  where deleted_at is null and moderation_status = 'clear';

create index photos_held_idx
  on photos (batch_year, created_at asc, id asc)
  where deleted_at is null and moderation_status <> 'clear';
