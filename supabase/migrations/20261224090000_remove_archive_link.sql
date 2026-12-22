-- Speed fix 5 (docs/audits/speed-and-flow-audit.md, R8): remove the old whole-archive family link and every old link that
-- was not for a batch. Sunil, 21 December 2026: "Remove after Dec 23";
-- on 22 December 2026 he asked for it that day. The date in the file name only sets the order.
--
-- APPLY ONLY WHEN NO OLD LINK IS LIVE. The pre-check says false while any old link is still inside its 72 hours.
--
-- WHAT CHANGES.
--   public.archive_glance         dropped, with its row (an ended link's token hash) and its end-time trigger.
--   public.glance_photos(...)     dropped.
--   guard_account_deletion()      no longer moves or removes the old link's row. It still refuses to delete the last admin.
--   share_link_live(text)         only a batch link is ever live, so an old member, photograph or archive link never opens.
--   share_link_photos(text)       shows a batch's photographs only; the other kinds' branches are gone.
--
-- WHAT DOES NOT CHANGE. No photograph, profile or share link row. Batch family links keep their 72 hours, their cap of 20
-- and their revoking. glance_guesses stays: it counts wrong guesses at family links. No grant changes.
--
-- APPLY ORDER. supabase/checks/20261224090000_remove_archive_link.pre.sql, this file, then
-- supabase/checks/20261224090000_remove_archive_link.post.sql. The app may be merged before or after. Safe to run twice.
-- Undo: supabase/rollbacks/20261224090000_remove_archive_link.down.sql (the old link's row is not brought back).

create or replace function public.guard_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heir uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ajinkyans-admins'));
  v_heir := public.other_admin(old.id);
  if old.role = 'admin' and v_heir is null then
    raise exception 'the last admin cannot delete their account' using errcode = 'P4030';
  end if;
  return old;
end;
$$;

drop function if exists public.glance_photos(text, date, timestamptz, uuid, integer);
drop table if exists public.archive_glance;

create or replace function public.share_link_live(p_token_hash text)
returns table (kind public.share_kind, photo_id uuid, batch_year integer, created_by uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.kind, l.photo_id, l.batch_year, l.created_by
  from public.share_links l
  join public.profiles sharer on sharer.id = l.created_by
  where l.token_hash = p_token_hash
    and l.kind = 'batch'
    and l.revoked_at is null
    and l.expires_at > now()
    and (sharer.status = 'vouched' or not public.vouching_enabled());
$$;

create or replace function public.share_link_photos(p_token_hash text)
returns setof public.photos
language sql
stable
security invoker
set search_path = ''
as $$
  select p.*
  from public.share_link_live(p_token_hash) link
  join public.photos p on p.batch_year = link.batch_year
  where p.deleted_at is null
    and p.moderation_status = 'clear';
$$;
