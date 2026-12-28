import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openErasureWorld } from "./photo-erasure-fixture";
import { story } from "./posts-fixture";
import { failing, type CheckRow } from "./read-only-checks";

// Phase 19b, first pull request: four migrations, in the order they are applied. The world is the database as it is live, with every
// one of them before the named one. `migrated` applies the named one too.
export const PHASE_19B = {
  vouch: "20261230120000_vouch_by_server",
  names: "20261230130000_one_space_in_names",
  record: "20261230140000_admin_actions",
  close: "20261231120000_close_vouch_for",
} as const;
export type Step = keyof typeof PHASE_19B;
/** The function the last one takes away. */
export const retiredWithVouching = ["vouch_for"] as const;

export const up = (step: Step) => readSupabase(`migrations/${PHASE_19B[step]}.sql`);
export const down = (step: Step) => readSupabase(`rollbacks/${PHASE_19B[step]}.down.sql`);
export const pre = (step: Step) => readSupabase(`checks/${PHASE_19B[step]}.pre.sql`);
export const post = (step: Step) => readSupabase(`checks/${PHASE_19B[step]}.post.sql`);

export async function openWorld(step: Step, options: { migrated: boolean }) {
  const db = await openErasureWorld({ migrated: true });
  for (const name of Object.keys(PHASE_19B) as Step[]) {
    if (name === step) break;
    await db.exec(up(name));
  }
  if (options.migrated) await db.exec(up(step));
  return db;
}

/** What a check says after a change that is always rolled back. */
export async function rowsAfter(db: PGlite, check: string, change: string) {
  let rows: CheckRow[] = [];
  await story(db, async () => {
    await db.exec(change);
    rows = (await db.query<CheckRow>(check)).rows;
  });
  return rows;
}
export const failingAfter = async (db: PGlite, check: string, change: string) => failing(await rowsAfter(db, check, change));
