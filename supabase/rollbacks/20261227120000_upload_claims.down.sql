-- Undo 20261227120000_upload_claims.sql. Not a migration: the Supabase CLI never applies this folder.
-- Roll the app back first: the app of Phase 17 asks claim_upload before it stores a photograph, and adds none without it. The app
-- before it asks for a bot check with every photograph again. No photograph is changed; only the count of the last day is lost.
-- Safe to run twice.

drop trigger if exists photos_claim on public.photos;
drop function if exists public.photo_takes_claim();
drop function if exists public.claim_upload(uuid);
drop function if exists public.upload_check_passed(uuid);
drop function if exists public.take_upload_claim(uuid, uuid);
drop table if exists public.upload_claims;
