create or replace function search_photos(
  p_batch integer default null,
  p_decade integer default null,
  p_house photo_house default null,
  p_occasion occasion default null,
  p_school_number text default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  decade integer,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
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
    uploader.school_number,
    p.capture_year,
    p.decade,
    p.batch_year,
    p.house,
    p.occasion,
    p.occasion_note,
    p.created_at
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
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
      p_before is null
      or p.created_at < p_before
      or (p.created_at = p_before and p_before_id is not null and p.id < p_before_id)
    )
  order by p.created_at desc, p.id desc
  limit least(coalesce(p_limit, 24), 48);
$$;

create or replace function tag_email_candidates(p_photo_id uuid)
returns table (
  notification_id uuid,
  to_email text,
  school_number text,
  photo_id uuid
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select n.id, u.email::text, n.school_number, n.photo_id
  from notifications n
  join auth.users u on u.id = n.user_id
  where n.photo_id = p_photo_id
    and n.actor_id = auth.uid()
    and n.kind = 'photo_tag'
    and n.email_status = 'pending';
$$;

create or replace function tag_emails_sent_today()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from notifications
  where actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= utc_day_start();
$$;

create or replace function complete_tag_email(notification_id uuid, status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if status not in ('sent', 'skipped', 'failed') then
    raise exception 'invalid email status';
  end if;
  update notifications
  set email_status = status
  where id = notification_id
    and actor_id = auth.uid()
    and kind = 'photo_tag'
    and email_status = 'pending';
end;
$$;
