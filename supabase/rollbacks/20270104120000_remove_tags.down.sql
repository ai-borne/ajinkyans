-- Undo 20270104120000_remove_tags.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back FIRST: the remove button calls what this takes away. LOST with the two tables: who took themselves off which photograph
-- (they can be tagged there again), and the counts of the present hour and day. A tag that was removed stays removed.
-- The record of admin actions keeps its lines. If one of them says tag_removed, the record goes on knowing that word.
-- Safe to run twice.

drop trigger if exists photo_tags_forget_notice on public.photo_tags;
drop trigger if exists photo_tags_stay_off on public.photo_tags;
drop function if exists public.forget_tag_notice();
drop function if exists public.keep_tag_off();
drop function if exists public.remove_tag(uuid, uuid);
drop function if exists public.removable_tags(uuid);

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
       !~ '(^|/)rpc/(blocked_members|feed_photos|feed_posts|held_photos|notices_page|pending_members)$'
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
    ) then 'skipped' else 'pending' end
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
  where n.photo_id = p_photo_id
    and n.actor_id = p_tagger
    and n.kind = 'photo_tag'
    and n.email_status = 'pending'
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
  select count(*)::integer
  from public.notifications
  where actor_id = p_tagger
    and kind = 'photo_tag'
    and email_status = 'sent'
    and created_at >= public.utc_day_start();
$$;

drop table if exists public.tag_pace;
drop table if exists public.tags_taken_off;
drop index if exists public.notifications_tag_idx;

do $$
begin
  if not exists (select 1 from public.admin_actions where action = 'tag_removed') then
    alter table public.admin_actions
      drop constraint if exists admin_actions_action,
      add constraint admin_actions_action check (action in (
        'photo_released', 'photo_removed', 'post_removed', 'report_kept', 'report_removed', 'admin_added', 'vouching_on', 'vouching_off'
      ));
  end if;
end;
$$;

notify pgrst, 'reload schema';
