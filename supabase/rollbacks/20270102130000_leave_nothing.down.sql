-- Undo 20270102130000_leave_nothing.sql. Not a migration: the Supabase CLI never applies this folder.
-- Tags that went with a member stay gone. A vouch whose voucher has left keeps its empty address: the column goes back to "never
-- empty" only while there is no such vouch, and otherwise stays as it is.
-- Safe to run twice.

drop trigger if exists profiles_forget_member on public.profiles;
drop function if exists public.forget_member();
drop index if exists public.vouches_vouched_by_idx;
do $$
begin
  if not exists (select 1 from public.vouches where ip_hash is null) then
    alter table public.vouches drop constraint if exists vouches_hash_with_voucher, alter column ip_hash set not null;
  end if;
end;
$$;
