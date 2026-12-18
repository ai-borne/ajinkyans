-- Captain review: whether a batch captain may release a held photograph. Off by default, so only an admin can.
--
-- ONE SETTING, ONE PLACE. The setting is the row app_flags.key = 'captain_review', next to the vouching setting.
-- Everything reads it through captain_review_enabled(): the app (the review page, the menu, the allow route and
-- the wording) calls that function, and the guard below calls the same function. Nothing else holds a copy, so the app
-- and the database cannot drift apart. To switch it, change the one row (see the end of this file).
--
-- WHY A GUARD. The row rules let a captain update a held photograph in their batch, and the app is not the only way
-- to reach the database: a captain's own sign-in can send the update directly. The guard stops a signed-in member who
-- is not an admin from changing a photograph from held to clear while the setting is off. It does not touch the row
-- rules, and it does not stop a captain removing a photograph (that changes deleted_at, not the status).
--
-- NOT AFFECTED: the photo check and the SQL editor, which have no signed-in member (auth.uid() is null), so the
-- check can still set any status and so can you, by hand.
--
-- Safe to run twice. Run 20261207120000_suppress_vouch.sql first (it creates app_flags); it is already applied.

insert into app_flags (key, enabled) values ('captain_review', false) on conflict (key) do nothing;

create or replace function captain_review_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select enabled from app_flags where key = 'captain_review'), false);
$$;

revoke all on function captain_review_enabled() from public, anon;
grant execute on function captain_review_enabled() to anon, authenticated;

create or replace function guard_photo_release()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.moderation_status = 'clear'
    and old.moderation_status is distinct from 'clear'
    and (select auth.uid()) is not null
    and not (select is_admin())
    and not (select captain_review_enabled())
  then
    raise exception 'Only an admin can release a held photograph' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists photos_guard_release on photos;
create trigger photos_guard_release
  before update of moderation_status on photos
  for each row
  execute function guard_photo_release();

-- To let captains release held photographs:  update app_flags set enabled = true  where key = 'captain_review';
-- To stop them again:                        update app_flags set enabled = false where key = 'captain_review';
