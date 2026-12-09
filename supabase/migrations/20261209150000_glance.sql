-- One family link for the whole archive. The row stores the token hash.
-- anon has no grant on photos. Lookup goes through glance_photos, which is
-- not granted to anon or authenticated. The route uses the service role.

create table archive_glance (
  id integer primary key check (id = 1),
  token_hash text not null check (char_length(token_hash) = 64 and token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references profiles (id),
  rotated_at timestamptz
);

create table glance_guesses (
  id bigint generated always as identity primary key,
  client_hash text not null check (char_length(client_hash) = 64),
  created_at timestamptz not null default now()
);

create index glance_guesses_client_idx on glance_guesses (client_hash, created_at desc);

alter table archive_glance enable row level security;
alter table archive_glance force row level security;
alter table glance_guesses enable row level security;
alter table glance_guesses force row level security;

revoke all on table public.photos from anon;
revoke all on table public.archive_glance from public, anon, authenticated;
revoke all on table public.glance_guesses from public, anon, authenticated;

create function glance_photos(
  p_token_hash text,
  p_cursor_capture_on date default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  uploader_id uuid,
  uploader_username text,
  uploader_school_number text,
  capture_year integer,
  capture_on date,
  decade integer,
  batch_year integer,
  house photo_house,
  occasion occasion,
  occasion_note text,
  created_at timestamptz,
  tagged_usernames text[]
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.uploader_id,
    uploader.username,
    uploader.school_number,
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
        from photo_tags t
        join profiles tagged on tagged.school_number = t.school_number
        where t.photo_id = p.id
      ),
      '{}'::text[]
    ) as tagged_usernames
  from photos p
  join profiles uploader on uploader.id = p.uploader_id
  where exists (
    select 1 from archive_glance g where g.token_hash = p_token_hash
  )
    and p.deleted_at is null
    and p.moderation_status = 'clear'
    and (
      p_cursor_id is null
      or (
        p_cursor_capture_on is not null
        and (
          p.capture_on > p_cursor_capture_on
          or (
            p.capture_on = p_cursor_capture_on
            and (
              p.created_at > p_cursor_created_at
              or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
            )
          )
          or p.capture_on is null
        )
      )
      or (
        p_cursor_capture_on is null
        and p.capture_on is null
        and (
          p.created_at > p_cursor_created_at
          or (p.created_at = p_cursor_created_at and p.id > p_cursor_id)
        )
      )
    )
  order by p.capture_on asc nulls last, p.created_at asc, p.id asc
  limit least(coalesce(p_limit, 24), 48);
$$;

revoke all on function public.glance_photos(text, date, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.glance_photos(text, date, timestamptz, uuid, integer) to service_role;
grant select, insert, update on table public.archive_glance to service_role;
grant select, insert, delete on table public.glance_guesses to service_role;
grant usage, select on sequence public.glance_guesses_id_seq to service_role;
