alter table profiles enable row level security;
alter table vouches enable row level security;
alter table photos enable row level security;
alter table photo_tags enable row level security;
alter table notifications enable row level security;
alter table batch_captains enable row level security;

alter table profiles force row level security;
alter table vouches force row level security;
alter table photos force row level security;
alter table photo_tags force row level security;
alter table notifications force row level security;
alter table batch_captains force row level security;

create policy profiles_select on profiles
for select to authenticated
using (id = auth.uid() or is_vouched());

create policy profiles_insert on profiles
for insert to authenticated
with check (
  id = auth.uid()
  and status = 'pending'
  and role = 'alumnus'
);

create policy profiles_update on profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy vouches_select on vouches
for select to authenticated
using (is_vouched());

create policy photos_select on photos
for select to authenticated
using (deleted_at is null and is_vouched());

create policy photos_insert on photos
for insert to authenticated
with check (uploader_id = auth.uid() and is_vouched());

create policy photos_soft_delete on photos
for update to authenticated
using (
  deleted_at is null
  and is_vouched()
  and (
    is_admin()
    or exists (
      select 1
      from batch_captains c
      join profiles uploader on uploader.id = photos.uploader_id
      where c.profile_id = auth.uid()
        and (
          c.passout_year = photos.batch_year
          or c.passout_year = uploader.passout_year
        )
    )
  )
)
with check (deleted_at is not null and deleted_by = auth.uid());

create policy photo_tags_select on photo_tags
for select to authenticated
using (is_vouched());

create policy photo_tags_insert on photo_tags
for insert to authenticated
with check (
  created_by = auth.uid()
  and is_vouched()
  and exists (
    select 1 from photos
    where photos.id = photo_id and photos.deleted_at is null
  )
);

create policy notifications_select on notifications
for select to authenticated
using (user_id = auth.uid());

create policy notifications_update on notifications
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy batch_captains_select on batch_captains
for select to authenticated
using (is_vouched());

revoke all on profiles, vouches, photos, photo_tags, notifications, batch_captains from public, anon;
revoke all on function utc_day_start() from public, anon;
revoke all on function lock_profile_columns() from public, anon, authenticated;
revoke all on function enforce_upload_quota() from public, anon, authenticated;
revoke all on function enforce_photo_year() from public, anon, authenticated;
revoke all on function notify_photo_tag() from public, anon, authenticated;
revoke all on function is_vouched() from public, anon;
revoke all on function is_admin() from public, anon;
revoke all on function vouch_for(uuid, text) from public, anon;
revoke all on function promote_founder(uuid) from public, anon, authenticated;
revoke all on function appoint_captain(uuid, integer) from public, anon;
revoke all on function search_photos(integer, integer, photo_house, occasion, text, timestamptz, uuid, integer) from public, anon;
revoke all on function tag_email_candidates(uuid) from public, anon;
revoke all on function tag_emails_sent_today() from public, anon;
revoke all on function complete_tag_email(uuid, text) from public, anon;

grant usage on schema public to authenticated;

grant select (
  id, username, school_number, joining_year, passout_year,
  junior_house, senior_house, girls_hostel, city, profession,
  status, role, created_at, updated_at
) on profiles to authenticated;

grant insert (
  id, username, school_number, joining_year, passout_year,
  junior_house, senior_house, girls_hostel, city, profession,
  status, role
) on profiles to authenticated;

grant update (
  username, joining_year, passout_year, junior_house, senior_house,
  girls_hostel, city, profession
) on profiles to authenticated;

grant select (id, subject_id, vouched_by, school_number, ip_hash, created_at) on vouches to authenticated;

grant select (
  id, uploader_id, display_key, master_key, capture_year, decade,
  batch_year, house, occasion, occasion_note, deleted_at, deleted_by, created_at
) on photos to authenticated;

grant insert (
  id, uploader_id, display_key, master_key, capture_year,
  batch_year, house, occasion, occasion_note
) on photos to authenticated;

grant update (deleted_at, deleted_by) on photos to authenticated;

grant select (id, photo_id, school_number, created_by, created_at) on photo_tags to authenticated;
grant insert (photo_id, school_number, created_by) on photo_tags to authenticated;

grant select (
  id, user_id, kind, photo_id, school_number, actor_id, read_at, email_status, created_at
) on notifications to authenticated;
grant update (read_at) on notifications to authenticated;

grant select (passout_year, profile_id, appointed_by, created_at) on batch_captains to authenticated;

grant execute on function is_vouched() to authenticated;
grant execute on function is_admin() to authenticated;
grant execute on function vouch_for(uuid, text) to authenticated;
grant execute on function appoint_captain(uuid, integer) to authenticated;
grant execute on function search_photos(integer, integer, photo_house, occasion, text, timestamptz, uuid, integer) to authenticated;
grant execute on function tag_email_candidates(uuid) to authenticated;
grant execute on function tag_emails_sent_today() to authenticated;
grant execute on function complete_tag_email(uuid, text) to authenticated;
grant execute on function promote_founder(uuid) to service_role;
