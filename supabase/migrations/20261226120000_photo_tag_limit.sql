-- Hold a photograph to 20 tags in the database, as the app already does (MAX_TAGS_PER_PHOTO in packages/core/src/constants.ts).
--
-- WHY. The app counts a photograph's tags, then adds more. Two requests at the same moment each count before the other has
-- saved, so together they could pass the limit. Only the database sees both.
--
-- WHAT CHANGES. One trigger function, enforce_photo_tag_limit, and one trigger on photo_tags that runs it once after each
-- request that adds tags. It takes a lock for the photograph, held until the request is saved, and then counts, so a second
-- request for the same photograph waits and counts the first one's tags too. Over 20, the whole request is refused with code
-- P4292 and nothing of it is saved. A tag that is already there is still answered as a duplicate (23505).
-- The count reads one photograph's tags through the index photo_tags_unique, so it does not grow with the archive.
--
-- WHAT DOES NOT CHANGE. No tag is removed or changed: a photograph that already has more than 20 keeps them all, and only
-- cannot be given another. No table, column, row rule, right or other function. The function runs as its owner so that it
-- counts every tag whatever the row rules let the member see, and nobody may call it.
--
-- APPLY ORDER. After 20261224200000_remove_photo_captions.sql. Run supabase/checks/20261226120000_photo_tag_limit.pre.sql, then
-- this file in one go in the SQL editor, then supabase/checks/20261226120000_photo_tag_limit.post.sql: every row ok, and the KEEP
-- rows equal the pre-check's. It fits the app before and after this phase, so it can be applied before the app is deployed.
-- Safe to run twice. Undo: supabase/rollbacks/20261226120000_photo_tag_limit.down.sql.

create or replace function public.enforce_photo_tag_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo uuid;
begin
  -- In one order for every request, so two that tag the same photographs never wait for each other in a ring.
  for v_photo in select distinct a.photo_id from added a order by a.photo_id loop
    perform pg_advisory_xact_lock(hashtext('ajinkyans-photo-tags'), hashtext(v_photo::text));
    if (select count(*) from public.photo_tags t where t.photo_id = v_photo) > 20 then
      raise exception 'this photograph cannot take more tags' using errcode = 'P4292';
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.enforce_photo_tag_limit() from public, anon, authenticated, service_role;

drop trigger if exists photo_tags_limit on public.photo_tags;
create trigger photo_tags_limit
after insert on public.photo_tags
referencing new table as added
for each statement execute function public.enforce_photo_tag_limit();
