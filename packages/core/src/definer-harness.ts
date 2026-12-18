import type { PGlite } from "@electric-sql/pglite";

// Runs one call as one member and records what it did, so the same call can be compared across databases and across
// sessions that do and do not run a probe setup first. Every run is rolled back, so runs never touch each other.
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
export const ids = { member: id(11), pending: id(12), subject: id(13), admin: id(14), victim: id(15), service: id(16) };
export const rows = { photo: id(21), note: id(22), spare: id(23) };
export const emails = { victim: "victim@example.test" };
export const token = "a".repeat(64);

export type Actor = keyof typeof ids;
export type Scenario = {
  name: string;
  actor: Actor;
  role?: "authenticated" | "service_role";
  seed?: string;
  probe?: string;
  act: (db: PGlite) => Promise<unknown>;
  state?: string;
  expect?: unknown;
};
export type Observation = { result: { value: unknown } | { error: string }; state: unknown };

export async function seedBase(db: PGlite) {
  await db.query(
    `insert into auth.users (id, email) values ($1, 'member@example.test'), ($2, 'pending@example.test'),
       ($3, 'subject@example.test'), ($4, 'admin@example.test'), ($5, $6)`,
    [ids.member, ids.pending, ids.subject, ids.admin, ids.victim, emails.victim],
  );
  await db.query(
    `insert into profiles (id, username, school_number, joining_year, passout_year, status, role) values
       ($1, 'Asha', '1001', 1990, 2001, 'vouched', 'alumnus'), ($2, 'Bev', '1002', 1990, 2004, 'pending', 'alumnus'),
       ($3, 'Cara', '1003', 1990, 2004, 'pending', 'alumnus'), ($4, 'Admin', '1004', 1980, 1990, 'vouched', 'admin'),
       ($5, 'Dev', '1005', 1990, 2001, 'vouched', 'alumnus')`,
    [ids.member, ids.pending, ids.subject, ids.admin, ids.victim],
  );
  await db.exec(`update app_flags set enabled = true where key = 'vouching'`);
}

export async function observe(db: PGlite, scenario: Scenario, withProbe: boolean): Promise<Observation> {
  await db.exec("begin");
  try {
    if (scenario.seed) await db.exec(scenario.seed);
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ids[scenario.actor]]);
    await db.exec(`set local role ${scenario.role ?? "authenticated"}`);
    if (withProbe && scenario.probe) await db.exec(scenario.probe);
    await db.exec("savepoint call");
    let result: Observation["result"];
    try {
      result = { value: await scenario.act(db) };
    } catch (error) {
      await db.exec("rollback to savepoint call");
      const { code, message } = error as { code?: string; message: string };
      result = { error: `${code ?? ""} ${message}`.trim() };
    }
    await db.exec("reset role");
    const state = scenario.state ? (await db.query(scenario.state)).rows : null;
    return { result, state };
  } finally {
    await db.exec("rollback");
  }
}

export const rowsOf = async (db: PGlite, sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
