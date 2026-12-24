import type { PGlite } from "@electric-sql/pglite";
import { newcomerId, type Actor, type Flow, type Step } from "./base-table-flows-fixture";
import { BASE_TABLES, BASE_TABLES_NOW, GLANCE_SEQUENCE } from "./base-table-rights";
import { readSupabase } from "./definer-chain-fixture";
import { openReadOnlyWorld } from "./glance-read-only-fixture";
import { people } from "./share-links-fixture";
import { tableRightsSql } from "./table-rights";

// Least privilege on the five oldest tables. The world is the database as it is live: every migration up to and including
// the Phase 11 fix, Supabase's default grants, and the members, photographs, tag and family link the share-link world
// seeds. A newcomer who has signed in but has no profile yet is added, for onboarding. `migrated` applies this migration.
export const baseRightsName = "20261220180000_base_table_rights";
export const baseRightsUp = () => readSupabase(`migrations/${baseRightsName}.sql`);
export const baseRightsDown = () => readSupabase(`rollbacks/${baseRightsName}.down.sql`);
export const baseRightsPre = () => readSupabase(`checks/${baseRightsName}.pre.sql`);
export const baseRightsPost = () => readSupabase(`checks/${baseRightsName}.post.sql`);

export async function openBaseRightsWorld(options: { migrated: boolean }) {
  const db = await openReadOnlyWorld({ migrated: true });
  await db.query(`insert into auth.users (id, email) values ($1, 'newcomer@example.test')`, [newcomerId]);
  if (options.migrated) await db.exec(baseRightsUp());
  return db;
}

const readRights = async (db: PGlite, relation: string) =>
  (await db.query<{ rights: string }>(tableRightsSql(relation))).rows[0]?.rights;

export const rightsOn = (db: PGlite, table: (typeof BASE_TABLES_NOW)[number]) => readRights(db, `public.${table}`);
export const sequenceRights = (db: PGlite) => readRights(db, `public.${GLANCE_SEQUENCE}`);

// Every right on the five tables and the sequence, for comparing two databases.
export const allRights = async (db: PGlite) => ({
  tables: Object.fromEntries(await Promise.all(BASE_TABLES.map(async (table) => [table, await rightsOn(db, table)] as const))),
  sequence: await sequenceRights(db),
});

// Today, on Supabase: every right table-wide for members and the server, and the column grants of earlier migrations.
export const TABLE_WIDE_TODAY = "authenticated=arwdDxtm service_role=arwdDxtm";
export const SEQUENCE_TODAY = "anon=rwU authenticated=rwU service_role=rwU | ";

// Who each actor is to the database: a member's session (their id and the signed-in role), the server, or a visitor.
const members: Partial<Record<Actor, string>> = {
  ravi: people.ravi,
  mira: people.mira,
  admin: people.admin,
  pending: people.pending,
  newcomer: newcomerId,
};

async function become(db: PGlite, actor: Actor) {
  await db.exec("reset role");
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [members[actor] ?? ""]);
  await db.exec(`set local role ${actor === "service" ? "service_role" : actor === "anon" ? "anon" : "authenticated"}`);
}

// How much one step read or changed, the way the test compares it.
const counted = (step: Step, result: { rows: unknown[]; affectedRows?: number }) =>
  step.changed !== undefined ? result.affectedRows ?? 0 : step.rows === "some" ? (result.rows.length > 0 ? "some" : 0) : result.rows.length;

/** Runs a flow's steps in order, each as its own actor, in one transaction that is always rolled back. */
export async function runFlow(db: PGlite, flow: Flow) {
  const outcome: { step: number; got: number | "some" }[] = [];
  await db.exec("begin");
  try {
    for (const [index, step] of flow.steps.entries()) {
      await become(db, step.as);
      outcome.push({ step: index, got: counted(step, await db.query(step.sql, step.params ?? [])) });
    }
    return outcome;
  } finally {
    await db.exec("rollback");
  }
}

/** What a flow should read or change at each step. */
export const expectedOutcome = (flow: Flow) =>
  flow.steps.map((step, index) => ({ step: index, got: step.changed ?? step.rows ?? 0 }));

/** The error code one statement fails with as this actor, or "ran" if it does not fail. Always rolled back. */
export async function refusalOf(db: PGlite, actor: Actor, sql: string): Promise<string> {
  await db.exec("begin");
  try {
    await become(db, actor);
    await db.query(sql);
    return "ran";
  } catch (error) {
    return String((error as { code?: string }).code);
  } finally {
    await db.exec("rollback");
  }
}

export { people };
