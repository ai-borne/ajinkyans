import type { PGlite } from "@electric-sql/pglite";
import type { Actor } from "./base-table-flows-fixture";
import { readSupabase } from "./definer-chain-fixture";
import { openOwnIdsWorld } from "./own-photo-ids-fixture";
import { people, shots } from "./share-links-fixture";
import { tableRightsSql } from "./table-rights";

// The cleanup phase's tidy-up (20261221180000_privilege_tidy.sql). The world is the database as it is live: every
// migration through Phase 15b, Supabase's default grants, the members, photographs and family links of the earlier
// worlds, and one family-link guess already noted. `migrated` applies this migration.
export const tidyName = "20261221180000_privilege_tidy";
export const tidyUp = () => readSupabase(`migrations/${tidyName}.sql`);
export const tidyDown = () => readSupabase(`rollbacks/${tidyName}.down.sql`);
export const tidyPre = () => readSupabase(`checks/${tidyName}.pre.sql`);
export const tidyPost = () => readSupabase(`checks/${tidyName}.post.sql`);

export async function openTidyWorld(options: { migrated: boolean }) {
  const db = await openOwnIdsWorld({ migrated: true });
  await db.exec(`insert into public.glance_guesses (client_hash) values (repeat('e', 64))`);
  if (options.migrated) await db.exec(tidyUp());
  return db;
}

export const TIDY_RELATIONS = ["app_flags", "glance_guesses", "glance_guesses_id_seq"] as const;
export type TidyRelation = (typeof TIDY_RELATIONS)[number];

export const rightsOn = async (db: PGlite, relation: TidyRelation) =>
  (await db.query<{ rights: string }>(tableRightsSql(`public.${relation}`))).rows[0]?.rights;

// Supabase's default rights, which the server still holds on both tables today (members and visitors were left none).
export const TODAY: Record<TidyRelation, string> = {
  app_flags: "service_role=arwdDxtm | ",
  glance_guesses: "service_role=arwdDxtm | ",
  glance_guesses_id_seq: " | ",
};

// Every row rule on photos, as Postgres reads it back, for comparing two databases.
export const photoRulesSql = `
  select polname as name, polcmd as cmd, polroles::regrole[]::text as roles,
         pg_get_expr(polqual, polrelid) as using, pg_get_expr(polwithcheck, polrelid) as with_check
  from pg_policy where polrelid = 'public.photos'::regclass order by polname`;
export type PhotoRule = { name: string; cmd: string; roles: string; using: string | null; with_check: string | null };
export const photoRules = async (db: PGlite) => (await db.query<PhotoRule>(photoRulesSql)).rows;
export const moderateRule = async (db: PGlite) => (await photoRules(db)).find((rule) => rule.name === "photos_moderate");

/**
 * The soft-delete branch, tried the only way it could ever be reached: an admin's own update that removes a photograph,
 * with the column rights members lost in 20261220180000 lent back for the try. Gives the error code, or "ran". Rolled back.
 */
export async function directRemoval(db: PGlite) {
  await db.exec("begin");
  try {
    await db.exec(`grant update (deleted_at, deleted_by) on public.photos to authenticated`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [people.admin]);
    await db.exec("set local role authenticated");
    await db.query(`update public.photos set deleted_at = now(), deleted_by = $1 where id = $2`, [people.admin, shots.raviOld]);
    return "ran";
  } catch (error) {
    return String((error as { code?: string }).code);
  } finally {
    await db.exec("rollback");
  }
}

// Flows whose counts are tied to the base-rights world's seed (this world adds members, photographs and links). They
// touch neither table nor the rule this migration changes; base-table-flows.integration.test.ts runs them on their world.
export const SEED_BOUND_FLOWS = [
  "a newcomer makes their profile at onboarding",
  "the thumbnail backfill lists photographs and saves what it made",
  "a batch family link is made, listed, shown and revoked",
];

// The statements family-entry.ts sends through the API for a family-link guess, as PostgREST writes them (a write
// returns "1", not the row, because the app asks for nothing back).
export const GUESS_STATEMENTS = [
  `select client_hash, created_at from public.glance_guesses where client_hash = repeat('f', 64) and created_at >= now() - interval '1 hour'`,
  `delete from public.glance_guesses where client_hash = repeat('f', 64) and created_at < now() - interval '1 hour' returning 1`,
  `insert into public.glance_guesses (client_hash) values (repeat('f', 64)) returning 1`,
] as const;

// What no flow does on the two tables or the sequence. Each must be refused for lack of a right once the tidy is applied.
export const TIDY_REFUSED: { as: Actor; sql: string }[] = [
  { as: "service", sql: `select * from public.app_flags` },
  { as: "service", sql: `update public.app_flags set enabled = true where key = 'vouching'` },
  { as: "service", sql: `insert into public.app_flags (key, enabled) values ('another', true)` },
  { as: "service", sql: `delete from public.app_flags` },
  { as: "service", sql: `truncate public.app_flags` },
  { as: "service", sql: `select id from public.glance_guesses` },
  { as: "service", sql: `update public.glance_guesses set client_hash = repeat('0', 64)` },
  { as: "service", sql: `insert into public.glance_guesses (client_hash, created_at) values (repeat('0', 64), now() - interval '2 hours')` },
  { as: "service", sql: `truncate public.glance_guesses` },
  { as: "service", sql: `select nextval('public.glance_guesses_id_seq')` },
  { as: "ravi", sql: `select 1 from public.app_flags` },
  { as: "ravi", sql: `select 1 from public.glance_guesses` },
  { as: "ravi", sql: `select nextval('public.glance_guesses_id_seq')` },
  { as: "anon", sql: `select 1 from public.app_flags` },
  { as: "anon", sql: `select 1 from public.glance_guesses` },
  { as: "anon", sql: `select nextval('public.glance_guesses_id_seq')` },
];
