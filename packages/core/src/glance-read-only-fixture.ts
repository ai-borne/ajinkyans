import { readSupabase } from "./definer-chain-fixture";
import { expiryUp, openExpiryWorld } from "./share-link-expiry-fixture";
import { tableRightsSql } from "./table-rights";

// The fix to Phase 11: on Supabase, archive_glance was created with every right for the service role (default
// privileges), and Phase 11 revoked only insert and update. This migration leaves it read only. The world is the
// database as it is live: every migration up to Phase 11, with Supabase's default grants, and the links already made.
export const readOnlyName = "20261220160000_glance_read_only";
export const readOnlyUp = () => readSupabase(`migrations/${readOnlyName}.sql`);
export const readOnlyDown = () => readSupabase(`rollbacks/${readOnlyName}.down.sql`);
export const readOnlyPre = () => readSupabase(`checks/${readOnlyName}.pre.sql`);
export const readOnlyPost = () => readSupabase(`checks/${readOnlyName}.post.sql`);

export async function openReadOnlyWorld(options: { migrated: boolean }) {
  const db = await openExpiryWorld({ migrated: false });
  await db.exec(expiryUp());
  if (options.migrated) await db.exec(readOnlyUp());
  return db;
}

// Every right anyone but the owner holds on archive_glance, table-wide and per column.
export const glanceRightsSql = tableRightsSql("public.archive_glance");
