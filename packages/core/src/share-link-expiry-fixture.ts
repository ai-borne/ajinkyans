import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { addLink, glanceHash, hashFor, openShareWorld, people, revoke } from "./share-links-fixture";

// Phase 11: family links last 72 hours. A database with Phase 10 applied and the links a member could already hold (made
// before this migration: a batch link, an old whole-archive link, a revoked one, and the whole-archive family link from
// the seed), then, when `migrated`, this phase's migration. The tests move a link's end into the past as the owner to
// stand in for time passing: shortening is allowed, extending never is.
export const expiryName = "20261220140000_share_link_expiry";
export const expiryUp = () => readSupabase(`migrations/${expiryName}.sql`);
export const expiryDown = () => readSupabase(`rollbacks/${expiryName}.down.sql`);
export const expiryPre = () => readSupabase(`checks/${expiryName}.pre.sql`);
export const expiryPost = () => readSupabase(`checks/${expiryName}.post.sql`);

// The links already made when the migration is applied.
export const existing = { batch: hashFor(90), archive: hashFor(91), revoked: hashFor(92) };

export async function openExpiryWorld(options: { migrated: boolean }) {
  const db = await openShareWorld({ migrated: true });
  await addLink(db, { hash: existing.batch, by: people.ravi, kind: "batch", batch: 1998, createdAt: "1990-01-01T00:00:00Z" });
  await addLink(db, { hash: existing.archive, by: people.mira, kind: "archive", createdAt: "2020-01-01T00:00:00Z" });
  await addLink(db, { hash: existing.revoked, by: people.mira, kind: "batch", batch: 2004 });
  await revoke(db, existing.revoked);
  if (options.migrated) await db.exec(expiryUp());
  return db;
}

// Stands in for time passing: the link's end moves to a second ago.
export const expire = (db: PGlite, hash: string) =>
  db.query(`update public.share_links set expires_at = now() - interval '1 second' where token_hash = $1`, [hash]);
export const expireGlance = (db: PGlite) =>
  db.exec(`update public.archive_glance set expires_at = now() - interval '1 second' where id = 1`);

// Hours from now until a link ends, read by the database.
export const hoursLeft = async (db: PGlite, table: "share_links" | "archive_glance", hash: string) =>
  Number(
    (
      await db.query<{ hours: number }>(
        `select extract(epoch from expires_at - now()) / 3600 as hours from public.${table} where token_hash = $1`,
        [hash],
      )
    ).rows[0]?.hours,
  );

export const showsSql = `select public.share_link_shows($1, $2) as shows`;

export { addLink, glanceHash, hashFor, people, revoke };
