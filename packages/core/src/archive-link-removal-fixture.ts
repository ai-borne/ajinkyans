import type { PGlite } from "@electric-sql/pglite";
import { migrationNames, readSupabase } from "./definer-chain-fixture";
import { expiryName } from "./share-link-expiry-fixture";
import { addLink, hashFor, openShareWorld, people, shots } from "./share-links-fixture";

// Speed fix 5: the old whole-archive family link and every old non-batch share link are removed. The world is the
// database as it is live just before: links of the old kinds were made before Phase 11, then every migration ran. The
// whole-archive link and the old links have ended unless a test asks for them live. `migrated` applies the removal.
export const removalName = "20261224090000_remove_archive_link";
export const removalUp = () => readSupabase(`migrations/${removalName}.sql`);
export const removalDown = () => readSupabase(`rollbacks/${removalName}.down.sql`);
export const removalPre = () => readSupabase(`checks/${removalName}.pre.sql`);
export const removalPost = () => readSupabase(`checks/${removalName}.post.sql`);

// The functions this removal drops, so older guards over the full chain stop expecting them.
export const retiredFunctions = ["glance_photos"] as const;

export const oldLinks = { archive: hashFor(0x51), member: hashFor(0x52), photo: hashFor(0x53), batch: hashFor(0x54) };

export const endOldLinks = (db: PGlite) =>
  db.exec(`
    update public.archive_glance set expires_at = now() - interval '1 second';
    update public.share_links set expires_at = now() - interval '1 second' where kind <> 'batch';
  `);

export async function openRemovalWorld(options: { migrated: boolean; live?: boolean }) {
  const db = await openShareWorld({ migrated: true });
  await addLink(db, { hash: oldLinks.archive, by: people.mira, kind: "archive" });
  await addLink(db, { hash: oldLinks.member, by: people.ravi, kind: "member" });
  await addLink(db, { hash: oldLinks.photo, by: people.ravi, kind: "photo", photo: shots.raviNew });
  await addLink(db, { hash: oldLinks.batch, by: people.ravi, kind: "batch", batch: 1998 });
  for (const name of migrationNames().filter((entry) => entry >= expiryName && entry < removalName)) {
    await db.exec(readSupabase(`migrations/${name}.sql`));
  }
  if (!options.live) await endOldLinks(db);
  if (options.migrated) await db.exec(removalUp());
  return db;
}
