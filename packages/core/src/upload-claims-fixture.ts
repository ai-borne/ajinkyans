import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { callers, runAs, type Caller } from "./posts-fixture";
import { openTagIdWorld } from "./tag-id-readable-fixture";

// Phase 17: the database counts a member's photographs by the hour and the day, and says when a check that a person is there is
// needed. The world is the database as it is live. `migrated` applies this phase.
export const claimsName = "20261227120000_upload_claims";
export const claimsUp = () => readSupabase(`migrations/${claimsName}.sql`);
export const claimsDown = () => readSupabase(`rollbacks/${claimsName}.down.sql`);
export const claimsPre = () => readSupabase(`checks/${claimsName}.pre.sql`);
export const claimsPost = () => readSupabase(`checks/${claimsName}.post.sql`);

export async function openClaimsWorld(options: { migrated: boolean }) {
  const db = await openTagIdWorld({ migrated: true });
  if (options.migrated) await db.exec(claimsUp());
  return db;
}

/** What the upload route asks before it stores anything. */
export const claimSql = (key = "gen_random_uuid()") => `select public.claim_upload(${key})`;
/** What the server does once Cloudflare has said that a person is there. */
export const passedSql = (member: string) => `select public.upload_check_passed('${member}')`;

/** Photographs this member has counted already, all this many minutes ago. Run as the owner. */
export const counted = (as: Caller, count: number, minutesAgo: number) =>
  `insert into public.upload_claims (member_id, upload_key, claimed_at)
   select '${callers[as]}', gen_random_uuid(), now() - interval '${minutesAgo} minutes' from generate_series(1, ${count});`;

export const claimsOf = async (db: PGlite, as: Caller) =>
  (await db.query<{ n: number }>(`select count(*)::int as n from public.upload_claims where member_id = $1`, [callers[as]])).rows[0]!.n;

/** The error code a statement fails with as this caller, or "ran", after `setup` was run as the owner. Everything is rolled back. */
export const refusalAfter = (db: PGlite, as: Caller | "server", sql: string, setup = "") =>
  runAs(db, as, sql, setup).then(
    () => "ran",
    (error: { code?: string }) => String(error.code),
  );
