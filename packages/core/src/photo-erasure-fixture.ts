import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { runAs } from "./posts-fixture";
import { openSignInLinksWorld } from "./sign-in-links-fixture";

// Phase 19a: the files of a photograph that was removed are erased from storage after a while. The world is the database as it is
// live. `migrated` applies this phase.
export const erasureName = "20261229120000_photo_erasure";
export const erasureUp = () => readSupabase(`migrations/${erasureName}.sql`);
export const erasureDown = () => readSupabase(`rollbacks/${erasureName}.down.sql`);
export const erasurePre = () => readSupabase(`checks/${erasureName}.pre.sql`);
export const erasurePost = () => readSupabase(`checks/${erasureName}.post.sql`);

export async function openErasureWorld(options: { migrated: boolean }) {
  const db = await openSignInLinksWorld({ migrated: true });
  if (options.migrated) await db.exec(erasureUp());
  return db;
}

/** Puts every photograph back, so that a test's own are the only removed ones. Run as the owner. */
export const noneRemoved = "update public.photos set deleted_at = null, deleted_by = null where deleted_at is not null;";
/** Removes a photograph some days and minutes ago, by the member who added it or by somebody else. Run as the owner. */
export const removedAgo = (id: string, days: number, by: "uploader_id" | `'${string}'` | "null", minutes = 0) =>
  `update public.photos set deleted_at = now() - interval '${days} days ${minutes} minutes', deleted_by = ${by} where id = '${id}';`;

export const dueSql = (limit: number | null = 100) => `select id from public.removed_photo_ids(${limit})`;
export const noteSql = (...ids: string[]) => `select public.note_photos_erased(array[${ids.map((id) => `'${id}'`).join(", ")}]::uuid[])`;
/** What the server is told to erase after this setup. Everything is rolled back. */
export const dueAfter = async (db: PGlite, setup: string, limit?: number | null) =>
  (await runAs<{ id: string }>(db, "server", dueSql(limit), setup)).map(({ id }) => id);
