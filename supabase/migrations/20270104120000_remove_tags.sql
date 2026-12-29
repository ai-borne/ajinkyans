-- A tag can be taken off a photograph, and a member who took themselves off stays off.
-- SRP: one change, applied or undone as one unit: a tag that can be removed, and what has to go or stay with it.
--
-- WHAT CHANGES.
--   remove_tag()              new, the one way a member removes a tag: the member whose number it is, whoever added it, whoever posted the
--                             photograph, and an admin. Anybody else gets the answer a tag that is not there gets. At most 100 in an hour for
--                             one member (429, PT429). An admin's removal of a tag that is not theirs leaves a line in admin_actions.
--   removable_tags()          new: which tags of one photograph the member may remove, by the names the lists show, and which is their own.
--                             Never who added a tag. It is counted as a page of names by may_read_members(), which knows it now.
--   tags_taken_off            new table: a photograph and a member who took their own tag off it, and nothing else. No right for anybody. A row
--                             goes when that member tags themselves there again, with the photograph, and with the member's account.
--   photo_tags_stay_off       new trigger, before a tag is saved: passes over a tag of a member who took themselves off, unless they add it.
--   photo_tags_forget_notice  new trigger, after a tag is gone: its notice goes too, and with it an email that has not left.
--   tag_pace                  new table, one row for each member: tags removed in their latest hour, and the tag emails of today whose notice went
--                             with its tag. No right for anybody. It goes with the profile.
--   tag_emails_sent_today()   counts those too, so the daily limit of tag emails stays what it was.
--   notify_photo_tag(), tag_email_candidates()   no tag email to a member who is not confirmed. While confirming is off, everybody is.
--   admin_actions_action      knows tag_removed.
--   notifications_tag_idx     new index, so that finding a tag's notice does not read every notice.
-- WHAT DOES NOT CHANGE. No row. No right on photo_tags: members still cannot delete or change one there. No row rule. The Feed's lists.
--
-- APPLY ORDER. After 20270103120000_tag_numbers.sql and BEFORE the app that shows the remove button; the app that is live needs nothing for
-- it. Run supabase/checks/20270104120000_remove_tags.pre.sql, then this file in the SQL editor, then
-- supabase/checks/20270104120000_remove_tags.post.sql: every row ok, and the KEEP rows equal the pre-check's.
-- Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20270104120000_remove_tags.down.sql.

create table if not exists public.tags_taken_off (
  photo_id uuid not null references public.photos (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  primary key (photo_id, member_id)
);
create index if not exists tags_taken_off_member_idx on public.tags_taken_off (member_id);
alter table public.tags_taken_off enable row level security;
revoke all on table public.tags_taken_off from public, anon, authenticated, service_role;

create table if not exists public.tag_pace (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  hour timestamptz,
  removed integer not null default 0,
  day timestamptz,
  emails integer not null default 0
);
alter table public.tag_pace enable row level security;
revoke all on table public.tag_pace from public, anon, authenticated, service_role;

create index if not exists notifications_tag_idx on public.notifications (photo_id, school_number) where kind = 'photo_tag';

alter table public.admin_actions
  drop constraint if exists admin_actions_action,
  add constraint admin_actions_action check (action in (
    'photo_released', 'photo_removed', 'post_removed', 'report_kept', 'report_removed', 'admin_added', 'vouching_on', 'vouching_off', 'tag_removed'
  ));

create or replace function public.may_read_members()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member constant uuid := (select auth.uid());
  v_hour constant timestamptz := date_trunc('hour', now());
  v_pages integer;
begin
  if coalesce(current_setting('request.path', true), '')
       !~ '(^|/)rpc/(blocked_members|feed_photos|feed_posts|held_photos|notices_page|pending_members|removable_tags)$'
     or not public.is_vouched() then
    return false;
  end if;
  -- Both row rules ask within one request, which is one page.
  if coalesce(current_setting('ajinkyans.page_counted', true), '') = '' then
    perform set_config('ajinkyans.page_counted', '1', true);
    -- Losing a count in a crash does no harm, so nobody waits for it to reach the disk.
    perform set_config('synchronous_commit', 'off', true);
    insert into public.reading_pace as pace (member_id, hour, pages) values (v_member, v_hour, 1)
    on conflict (member_id) do update set
      hour = v_hour,
      pages = case when pace.hour = v_hour then pace.pages + 1 else 1 end,
      fast_at = case when pace.hour = v_hour and pace.pages + 1 = 300 then now() else pace.fast_at end
    returning pages into v_pages;
    if v_pages > 600 then
      raise sqlstate 'PT429' using message = 'too many pages in an hour';
    end if;
  end if;
  return true;
end;
$$;

create or replace function public.removable_tags(p_photo_id uuid)
returns table (id uuid, name text, own boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me constant uuid := (select auth.uid());
begin
  if not public.may_read_members() then
    return;
  end if;
  return query
  select t.id, coalesce(tagged.username, t.school_number), coalesce(tagged.id = v_me, false)
  from public.photos p
  join public.photo_tags t on t.photo_id = p.id
  left join public.profiles tagged on tagged.school_number = t.school_number
  where p.id = p_photo_id
    and public.can_read_photo(p.uploader_id, p.moderation_status, p.deleted_at)
    and (tagged.id = v_me or t.created_by = v_me or p.uploader_id = v_me or (select public.is_admin()))
  order by 2, 1;
end;
$$;
revoke all on function public.removable_tags(uuid) from public, anon, authenticated, service_role;
grant execute on function public.removable_tags(uuid) to authenticated;

create or replace function public.remove_tag(p_photo_id uuid, p_tag_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me constant uuid := (select auth.uid());
  v_hour constant timestamptz := date_trunc('hour', now());
  v_own boolean;
  v_theirs boolean;
  v_removed integer;
begin
  if not public.is_vouched() then
    return null;
  end if;
  -- The lock that adding a tag takes too, so that a tag cannot be added while its member is taking it off.
  perform pg_advisory_xact_lock(hashtext('ajinkyans-photo-tags'), hashtext(p_photo_id::text));
  select coalesce(tagged.id = v_me, false), coalesce(t.created_by = v_me, false) or p.uploader_id = v_me
  into v_own, v_theirs
  from public.photo_tags t
  join public.photos p on p.id = t.photo_id
  left join public.profiles tagged on tagged.school_number = t.school_number
  where t.id = p_tag_id and t.photo_id = p_photo_id and p.deleted_at is null;
  if not found or not (v_own or v_theirs or public.is_admin()) then
    return null;
  end if;

  insert into public.tag_pace as pace (member_id, hour, removed) values (v_me, v_hour, 1)
  on conflict (member_id) do update set
    hour = v_hour,
    removed = case when pace.hour = v_hour then pace.removed + 1 else 1 end
  returning removed into v_removed;
  if v_removed > 100 then
    raise sqlstate 'PT429' using message = 'too many tags removed in an hour';
  end if;

  if v_own then
    insert into public.tags_taken_off (photo_id, member_id) values (p_photo_id, v_me) on conflict do nothing;
  end if;
  delete from public.photo_tags where id = p_tag_id;
  if not (v_own or v_theirs) then
    insert into public.admin_actions (action, done_by, admin_id, item_id) values ('tag_removed', public.who_acts(), v_me, p_photo_id);
  end if;
  return p_tag_id;
end;
$$;
revoke all on function public.remove_tag(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.remove_tag(uuid, uuid) to authenticated;

create or replace function public.keep_tag_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid;
begin
  -- Whoever is taking this tag off holds the lock until that is saved, and is seen by what follows.
  perform pg_advisory_xact_lock(hashtext('ajinkyans-photo-tags'), hashtext(new.photo_id::text));
  select p.id into v_member from public.profiles p where p.school_number = new.school_number;
  if new.created_by = v_member then
    delete from public.tags_taken_off where photo_id = new.photo_id and member_id = v_member;
  elsif exists (select 1 from public.tags_taken_off o where o.photo_id = new.photo_id and o.member_id = v_member) then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function public.keep_tag_off() from public, anon, authenticated, service_role;
drop trigger if exists photo_tags_stay_off on public.photo_tags;
create trigger photo_tags_stay_off
before insert on public.photo_tags
for each row execute function public.keep_tag_off();

create or replace function public.forget_tag_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with gone as (
    delete from public.notifications n
    where n.kind = 'photo_tag' and n.photo_id = old.photo_id and n.school_number = old.school_number
    returning n.actor_id, n.email_status, n.created_at
  )
  insert into public.tag_pace as pace (member_id, day, emails)
  -- A tagger whose own account is being deleted has no row to count in.
  select gone.actor_id, public.utc_day_start(), count(*)::integer
  from gone join public.profiles tagger on tagger.id = gone.actor_id
  where gone.email_status in ('pending', 'sent') and gone.created_at >= public.utc_day_start()
  group by gone.actor_id
  on conflict (member_id) do update set
    emails = case when pace.day = excluded.day then pace.emails else 0 end + excluded.emails,
    day = excluded.day;
  return null;
end;
$$;
revoke all on function public.forget_tag_notice() from public, anon, authenticated, service_role;
drop trigger if exists photo_tags_forget_notice on public.photo_tags;
create trigger photo_tags_forget_notice
after delete on public.photo_tags
for each row execute function public.forget_tag_notice();

create or replace function public.notify_photo_tag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, photo_id, school_number, actor_id, email_status)
  select p.id, 'photo_tag', new.photo_id, new.school_number, new.created_by,
    case when exists (
      select 1 from public.member_blocks b
      where b.blocker_id = p.id
        and b.blocked_id = new.created_by
    ) or not (p.status = 'vouched' or not public.vouching_enabled()) then 'skipped' else 'pending' end
  from public.profiles p
  where p.school_number = new.school_number
    and p.id <> new.created_by;
  return new;
end;
$$;

create or replace function public.tag_email_candidates(p_photo_id uuid, p_tagger uuid)
returns table (
  notification_id uuid,
  to_email text,
  school_number text,
  photo_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, u.email::text, n.school_number, n.photo_id
  from public.notifications n
  join auth.users u on u.id = n.user_id
  join public.profiles p on p.id = n.user_id
  where n.photo_id = p_photo_id
    and n.actor_id = p_tagger
    and n.kind = 'photo_tag'
    and n.email_status = 'pending'
    and (p.status = 'vouched' or not public.vouching_enabled())
    and not exists (
      select 1 from public.member_blocks b
      where b.blocker_id = n.user_id
        and b.blocked_id = n.actor_id
    );
$$;

create or replace function public.tag_emails_sent_today(p_tagger uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select count(*)::integer
    from public.notifications
    where actor_id = p_tagger
      and kind = 'photo_tag'
      and email_status = 'sent'
      and created_at >= public.utc_day_start()
  ) + coalesce((select t.emails from public.tag_pace t where t.member_id = p_tagger and t.day = public.utc_day_start()), 0);
$$;

-- The Data API has to know the new functions at once.
notify pgrst, 'reload schema';
