-- Phase 10 of docs/plans/social-redesign.md: share links for one photograph or one album (database only; nothing changes
-- on screen until Phase 11).
--
-- WHY. Sunil's decisions 4 and 8 of the first round: a member shares any photograph or album with family, and the family
-- view says "Shared by <name>, Batch of <year>". So each member's link is their own. His answer 5: links never expire,
-- and each can be revoked (members their own, admins any; Phase 11's server route checks which).
--
-- WHAT CHANGES.
--   share_kind          new type: photo, batch, member (the sharer's own photographs), archive.
--   share_links         new. One row per link: the SHA-256 hash of its token (never the token), who made it, the kind and
--                       exactly that kind's target, when it was made, and when it was revoked. No expiry. One live link per
--                       member and target. Row security on and forced, with no rules and no grant to anon or
--                       authenticated, like archive_glance: only the server's own client (the service role) reads it, and
--                       it may add a link or set revoked_at, never change a target or delete one. A link goes with its
--                       sharer's account and with the photograph it shares.
--   share_link_live(text)   new, private: the live link with this hash, if its sharer can still open the archive (the
--                       same rule as is_vouched()). Nobody may call it; the two functions below use it, so the rule is
--                       written once.
--   shared_photos(text, timestamptz, uuid, integer)  new, service role only: the clear, not removed photographs of that
--                       link's target, newest posted first, 1 to 48 a page, paged by posted time and id. Nothing for a
--                       revoked link or a sharer who is no longer a member. No member's id or school number is returned.
--   share_link_header(text)  new, service role only: the sharer's username and pass-out year, the kind and the batch
--                       year. Nothing else about the sharer.
--
-- WHAT DOES NOT CHANGE. No existing row is touched. The whole-archive family link (archive_glance, glance_photos, /g/…)
-- keeps working. Wrong guesses at a share link will be counted in glance_guesses, with its limits, by the Phase 11 route;
-- that table is unchanged.
--
-- APPLY ORDER. Run supabase/checks/20261220120000_share_links.pre.sql, then this file in one go in the SQL editor, then
-- supabase/checks/20261220120000_share_links.post.sql. Nothing on screen calls these yet, so the PR may merge before or
-- after; Phase 11 needs this applied first. Safe to run twice.
-- Undo: supabase/rollbacks/20261220120000_share_links.down.sql (an app from Phase 11 on must be rolled back first).

do $$
begin
  if to_regtype('public.share_kind') is null then
    create type public.share_kind as enum ('photo', 'batch', 'member', 'archive');
  end if;
end;
$$;

create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  kind public.share_kind not null,
  photo_id uuid references public.photos (id) on delete cascade,
  batch_year integer,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint share_links_token_hash check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint share_links_target check (
    (kind = 'photo' and photo_id is not null and batch_year is null)
    or (kind = 'batch' and photo_id is null and batch_year is not null)
    or (kind in ('member', 'archive') and photo_id is null and batch_year is null)
  ),
  constraint share_links_batch_year check (batch_year is null or batch_year between 1961 and 2100)
);

-- One live link per member and target; a revoked link frees the target for a new one.
create unique index if not exists share_links_live_once_idx
on public.share_links (created_by, kind, photo_id, batch_year) nulls not distinct
where revoked_at is null;
create index if not exists share_links_photo_idx on public.share_links (photo_id) where photo_id is not null;
create index if not exists share_links_created_by_idx on public.share_links (created_by, created_at desc);

alter table public.share_links enable row level security;
alter table public.share_links force row level security;

revoke all on table public.share_links from public, anon, authenticated, service_role;
grant select, insert on table public.share_links to service_role;
grant update (revoked_at) on table public.share_links to service_role;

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
    and l.revoked_at is null
    and (sharer.status = 'vouched' or not public.vouching_enabled());
$$;

create or replace function public.shared_photos(
  p_token_hash text,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_username text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house public.photo_house,
  occasion public.occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 48 then
    raise exception 'shared_photos: limit must be between 1 and 48' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'shared_photos: a cursor needs both its time and its id' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    uploader.username,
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
        from public.photo_tags t
        join public.profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    )
  from public.share_link_live(p_token_hash) link
  join public.photos p on (
    (link.kind = 'photo' and p.id = link.photo_id)
    or (link.kind = 'batch' and p.batch_year = link.batch_year)
    or (link.kind = 'member' and p.uploader_id = link.created_by)
    or link.kind = 'archive'
  )
  join public.profiles uploader on uploader.id = p.uploader_id
  where p.deleted_at is null
    and p.moderation_status = 'clear'
    and (p_cursor_id is null or (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id))
  order by p.created_at desc, p.id desc
  limit p_limit;
end;
$$;

create or replace function public.share_link_header(p_token_hash text)
returns table (sharer_username text, sharer_passout_year integer, kind public.share_kind, batch_year integer)
language sql
stable
security definer
set search_path = ''
as $$
  select sharer.username, sharer.passout_year, link.kind, link.batch_year
  from public.share_link_live(p_token_hash) link
  join public.profiles sharer on sharer.id = link.created_by;
$$;

revoke all on function public.share_link_live(text) from public, anon, authenticated, service_role;
revoke all on function public.shared_photos(text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.share_link_header(text) from public, anon, authenticated;
grant execute on function public.shared_photos(text, timestamptz, uuid, integer) to service_role;
grant execute on function public.share_link_header(text) to service_role;
