-- Undo 20261228120000_sign_in_links.sql. Not a migration: the Supabase CLI never applies this folder.
-- Turn Apple off in Supabase (Authentication, Sign In / Providers) FIRST, then roll the app back, then run this. Ways to sign in that
-- members have already connected stay on their accounts; only requests of the last 10 minutes are lost.
-- Safe to run twice.

drop trigger if exists identities_guard_link on auth.identities;
drop function if exists public.guard_sign_in_link();
drop function if exists public.ask_sign_in_link(text);
drop table if exists public.sign_in_links;
