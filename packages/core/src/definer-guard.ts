// The one rule for a definer function's search_path, kept in one place. CI runs it on the full migration chain
// (definer-search-path-guard.integration.test.ts), and the read-only checks in supabase/checks/ carry the same text, which
// a test keeps in step. A definer function is safe when its search_path is empty, or ends in pg_temp.
export const safePathPredicate =
  "exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as c(setting) where c.setting = 'search_path=\"\"' or c.setting ~ '^search_path=.*pg_temp$')";

export const unsafeDefinersSql = `select n.nspname || '.' || p.proname as fn, coalesce(p.proconfig::text, 'no setting') as setting
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef
    and n.nspname not in ('pg_catalog', 'information_schema')
    and not ${safePathPredicate}
  order by 1`;

export const hardenedFunctions = [
  "appoint_captain", "captain_review_enabled", "complete_tag_email", "enforce_upload_burst", "glance_photos",
  "is_admin", "is_vouched", "notify_photo_tag", "promote_founder", "tag_email_candidates", "tag_emails_sent_today",
  "upload_burst_count", "vouch_for", "vouching_enabled",
] as const;
