-- Undo 20270108120000_kept_photos_and_sign_outs.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first, then run this. Safe to run twice.
-- LOST: a sign-out that is unfinished at that moment, and the older app says "finished" for it. Nothing else.

drop function if exists public.photos_not_shown(uuid[]);
drop function if exists public.end_sign_ins(uuid, uuid, timestamptz, timestamptz);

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
revoke all on function public.may_read_members() from public, anon, authenticated, service_role;
grant execute on function public.may_read_members() to authenticated;

notify pgrst, 'reload schema';
