-- Let a member connect a second way to sign in, such as Apple beside Google, by asking for it from inside their account.
--
-- WHY. One alumnus has one account, and may want two ways into it. A way to sign in is a key to the account, so it is the member who
-- adds it, signed in, in Settings.
--
-- WHAT CHANGES.
--   sign_in_links             a new table: which member asked to connect which provider, and when. One row for a member at most. Nobody
--                             can read or change it through the API. It goes with the member's account.
--   ask_sign_in_link(text)    notes that the signed-in member is about to connect 'google' or 'apple'. For members, for themselves.
--   guard_sign_in_link()      and its trigger identities_guard_link on Supabase's auth.identities, run before a way to sign in is added.
--                             A new account's first one is added as before. For an account that has a sign-in or a profile, it is added
--                             only when its member asked for that provider in the last 10 minutes, and the request is then used up.
--                             Anything else is refused with code 42501, and nothing of it is saved.
--
-- WHAT DOES NOT CHANGE. Nobody is signed out, and every way to sign in that members have keeps working: signing in again only updates
-- its row, which the trigger does not look at. No other table, row rule, right or function. Supabase allows projects to put triggers on
-- auth.identities (its notice of 21 April 2025).
--
-- APPLY ORDER. After 20261227180000_clean_text.sql, and before Apple is turned on in Supabase. Run
-- supabase/checks/20261228120000_sign_in_links.pre.sql, then this file in one go in the SQL editor, then
-- supabase/checks/20261228120000_sign_in_links.post.sql: every row ok, and the KEEP rows equal the pre-check's. It fits the app before
-- and after this phase. Safe to run twice. Undo: turn Apple off in Supabase and roll the app back first, then
-- supabase/rollbacks/20261228120000_sign_in_links.down.sql.

create table if not exists public.sign_in_links (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  provider text not null constraint sign_in_links_provider check (provider in ('google', 'apple')),
  asked_at timestamptz not null default now()
);
alter table public.sign_in_links enable row level security;
revoke all on table public.sign_in_links from public, anon, authenticated, service_role;

create or replace function public.ask_sign_in_link(p_provider text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null or not exists (select 1 from public.profiles where id = v_member) then
    raise exception 'only a member can connect a sign-in' using errcode = '42501';
  end if;
  if p_provider is null or p_provider not in ('google', 'apple') then
    raise exception 'ask_sign_in_link: not a sign-in we use' using errcode = '22023';
  end if;
  insert into public.sign_in_links (member_id, provider) values (v_member, p_provider)
  on conflict (member_id) do update set provider = excluded.provider, asked_at = now();
end;
$$;

create or replace function public.guard_sign_in_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from auth.identities where user_id = new.user_id)
     and not exists (select 1 from public.profiles where id = new.user_id) then
    return new;
  end if;
  delete from public.sign_in_links
  where member_id = new.user_id and provider = new.provider and asked_at > now() - interval '10 minutes';
  if not found then
    raise exception 'connect this sign-in from Settings' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.ask_sign_in_link(text) from public, anon, authenticated, service_role;
revoke all on function public.guard_sign_in_link() from public, anon, authenticated, service_role;
grant execute on function public.ask_sign_in_link(text) to authenticated;

drop trigger if exists identities_guard_link on auth.identities;
create trigger identities_guard_link
before insert on auth.identities
for each row execute function public.guard_sign_in_link();
