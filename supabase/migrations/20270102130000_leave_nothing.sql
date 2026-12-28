-- A member who deletes their account is taken out of other members' rows too.
--
-- WHAT CHANGES.
--   forget_member()               new trigger function, before a profile is deleted (runs as its owner, nobody may call it): the tags of
--                                 that member's school number go from every photograph, and the scrambled internet address on
--                                 each vouch they gave is emptied. The member they vouched for keeps their place.
--   vouches.ip_hash               may be empty now, but only on a vouch whose voucher has left (vouches_hash_with_voucher).
--   vouches_vouched_by_idx        new, so that finding a member's vouches does not read every vouch. The tags have their index already.
-- WHAT DOES NOT CHANGE. No row is touched now. No right, row rule or other function. The tags a member made of others stay, without a
-- maker, as before.
--
-- APPLY ORDER. Before or after the app, which needs nothing new. Run supabase/checks/20270102130000_leave_nothing.pre.sql, then this
-- file in the SQL editor, then supabase/checks/20270102130000_leave_nothing.post.sql: every row ok, and the KEEP rows equal the pre-check's.
-- Safe to run twice. Undo: supabase/rollbacks/20270102130000_leave_nothing.down.sql.

create index if not exists vouches_vouched_by_idx on public.vouches (vouched_by);
alter table public.vouches
  alter column ip_hash drop not null,
  drop constraint if exists vouches_hash_with_voucher,
  add constraint vouches_hash_with_voucher check (ip_hash is not null or vouched_by is null);

create or replace function public.forget_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.photo_tags where school_number = old.school_number;
  update public.vouches set vouched_by = null, ip_hash = null where vouched_by = old.id;
  return old;
end;
$$;
revoke all on function public.forget_member() from public, anon, authenticated, service_role;

drop trigger if exists profiles_forget_member on public.profiles;
create trigger profiles_forget_member
before delete on public.profiles
for each row execute function public.forget_member();
