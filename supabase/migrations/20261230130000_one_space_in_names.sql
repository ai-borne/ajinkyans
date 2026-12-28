-- Several spaces in a name are saved as one, the same rule as oneSpace in packages/core/src/schemas.ts.
--
-- WHAT CHANGES.
--   one_space_in_name()           makes several spaces in a new or changed name one. A trigger function: nobody may call it.
--   profiles_one_space            its trigger, before a name is added or changed. The rules on names, and the one that no name is taken
--                                 twice, look at what it saves.
--   profiles_username_one_space   a new rule: no saved name has two spaces in a row.
--
-- WHAT DOES NOT CHANGE. No saved name is touched, and no right, row rule, other table rule or other function. If a saved name has two
-- spaces in a row, this file stops with an error and changes nothing: the pre-check says so first.
--
-- APPLY ORDER. After 20261230120000_vouch_by_server.sql. Run supabase/checks/20261230130000_one_space_in_names.pre.sql, then this file
-- in one go in the SQL editor, then supabase/checks/20261230130000_one_space_in_names.post.sql: every row ok, and the KEEP rows equal
-- the pre-check's. The app works before and after it, so it may be applied before or after the app is deployed.
-- Safe to run twice. Undo: supabase/rollbacks/20261230130000_one_space_in_names.down.sql.

create or replace function public.one_space_in_name()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.username := regexp_replace(new.username, ' {2,}', ' ', 'g');
  return new;
end;
$$;
revoke all on function public.one_space_in_name() from public, anon, authenticated, service_role;

drop trigger if exists profiles_one_space on public.profiles;
create trigger profiles_one_space
before insert or update of username on public.profiles
for each row execute function public.one_space_in_name();

alter table public.profiles drop constraint if exists profiles_username_one_space;
alter table public.profiles add constraint profiles_username_one_space check (username !~ ' {2}');
