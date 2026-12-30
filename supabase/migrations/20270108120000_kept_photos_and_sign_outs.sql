-- A device can ask which of the photographs it keeps its member may not see, and the server can finish a sign-out later.
--
-- WHAT CHANGES.
--   photos_not_shown()    new, for members: which of these photographs, at most 50, the rule that every photograph is read by does not show
--                         them. It gives back ids that were asked, says nothing of the reason, and looks as the member who asks.
--   may_read_members()    counts each such question as one page (reading_pace), and refuses it past 200 in the hour. The lists keep their
--                         600.
--   end_sign_ins()        new, for the server alone: ends a member's sign-ins that began before a time, on every device, and says whether
--                         none of them is left. It deletes their rows in auth.sessions, as the sign-in service does when somebody signs out;
--                         what renews them goes with them. A pass whose own sign-in is over already reaches no further than the time when it
--                         was given.
--
-- WHAT DOES NOT CHANGE. No table, row, row rule, or other right. Nothing is deleted by applying it.
--
-- APPLY ORDER. After 20270107120000_uploads_and_leaving.sql and 20270106120000_close_old_tag_emails.sql, and BEFORE the app that asks. Run
-- supabase/checks/20270108120000_kept_photos_and_sign_outs.pre.sql, then this file in the SQL editor, then
-- supabase/checks/20270108120000_kept_photos_and_sign_outs.post.sql: every row ok, and the KEEP row equals the pre-check's. The app before it goes on
-- working. Safe to run twice. Undo: roll the app back first, then supabase/rollbacks/20270108120000_kept_photos_and_sign_outs.down.sql.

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
       !~ '(^|/)rpc/(blocked_members|feed_photos|feed_posts|held_photos|notices_page|pending_members|photos_not_shown|removable_tags)$'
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
    -- A device that asks what it may keep stops here, so that its questions leave the member's own reading alone.
    if v_pages > 600 or (v_pages > 200 and current_setting('request.path', true) ~ '(^|/)rpc/photos_not_shown$') then
      raise sqlstate 'PT429' using message = 'too many pages in an hour';
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.may_read_members() from public, anon, authenticated, service_role;
grant execute on function public.may_read_members() to authenticated;

create or replace function public.photos_not_shown(p_ids uuid[])
returns table (id uuid)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  if p_ids is null or cardinality(p_ids) > 50 then
    raise exception 'photos_not_shown: at most 50 at a time' using errcode = '22023';
  end if;
  -- Somebody who may see no photograph at all is refused, and not told that every one is to go.
  if not public.may_read_members() then
    raise exception 'only a member who sees photographs can ask' using errcode = '42501';
  end if;
  return query
    select distinct asked.id from unnest(p_ids) as asked (id)
    where asked.id is not null and not exists (select 1 from public.photos p where p.id = asked.id);
end;
$$;

create or replace function public.end_sign_ins(p_member uuid, p_sign_in uuid, p_given_at timestamptz, p_left_at timestamptz)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_before timestamptz := least(p_left_at, now());
begin
  if p_member is null or p_sign_in is null or p_given_at is null or p_left_at is null then
    raise exception 'end_sign_ins: something is missing' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.sessions s where s.id = p_sign_in and s.user_id = p_member) then
    v_before := least(v_before, p_given_at);
  end if;
  -- The sign-in it was pressed in always goes, whatever the clocks of two machines say.
  delete from auth.sessions s where s.user_id = p_member and (s.created_at < v_before or s.id = p_sign_in);
  return not exists (select 1 from auth.sessions s where s.user_id = p_member and (s.created_at < v_before or s.id = p_sign_in));
end;
$$;

revoke all on function public.photos_not_shown(uuid[]) from public, anon, authenticated, service_role;
revoke all on function public.end_sign_ins(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.photos_not_shown(uuid[]) to authenticated;
grant execute on function public.end_sign_ins(uuid, uuid, timestamptz, timestamptz) to service_role;

-- The Data API has to know the new functions at once.
notify pgrst, 'reload schema';
