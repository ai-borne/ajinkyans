import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue, rowCounts } from "./account-deletion-fixture";
import { MEMBER_FLOWS, SERVER_FLOWS } from "./base-table-flows-fixture";
import { COLUMNS, SERVER_ONLY_TABLES, expectedRights } from "./base-table-rights";
import { expectedOutcome, refusalOf, runFlow } from "./base-table-rights-fixture";
import { openChainDb } from "./definer-chain-fixture";
import {
  GUESS_STATEMENTS,
  SEED_BOUND_FLOWS,
  TIDY_REFUSED,
  TIDY_RELATIONS,
  TODAY,
  directRemoval,
  moderateRule,
  openTidyWorld,
  photoRules,
  rightsOn,
  tidyDown,
  tidyUp,
} from "./privilege-tidy-fixture";

// The cleanup phase's tidy-up: the server keeps only what it uses on app_flags and glance_guesses, nobody but the owner
// uses the guesses sequence, and photos_moderate loses its soft-delete branch, which nothing could reach. Run twice, the
// migration and its rollback each end where one run does. Nothing the app does may break.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let latest: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openTidyWorld({ migrated: false })));
  await after.exec(tidyUp());
  await after.exec(tidyUp());
  await undone.exec(tidyUp());
  await undone.exec(tidyDown());
  await undone.exec(tidyDown());
  latest = await openChainDb();
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, undone, latest].map((db) => db?.close()));
});

const CLEAR_AND_KEPT = "((moderation_status = 'clear'::moderation_status) AND (deleted_at IS NULL))";

describe("on the database as it is live", () => {
  it.each(TIDY_RELATIONS)("%s shows today's rights", async (relation) => {
    expect(await rightsOn(before, relation)).toBe(TODAY[relation]);
  });

  it("retired_batch_captains is already gone (Phase 14 dropped it), so there is nothing to narrow there", async () => {
    const { rows } = await before.query<{ there: boolean }>(`select to_regclass('public.retired_batch_captains') is not null as there`);
    expect(rows[0]?.there).toBe(false);
  });

  it("photos_moderate still lets a change through when it removes the photograph", async () => {
    expect((await moderateRule(before))?.with_check).toMatch(/deleted_by = \( SELECT auth\.uid\(\)/);
  });

  it("that branch is dead: even with the column rights lent back, an admin's own removal fails the read rule", async () => {
    expect(await directRemoval(before)).toBe("42501");
  });
});

describe("the migration, run twice", () => {
  it.each(SERVER_ONLY_TABLES)("leaves %s with exactly the rights the audit lists", async (table) => {
    expect(await rightsOn(after, table)).toBe(expectedRights(table));
  });

  it("leaves the guesses sequence to its owner alone", async () => {
    expect(await rightsOn(after, "glance_guesses_id_seq")).toBe(" | ");
  });

  it("leaves photos_moderate letting through only a release: cleared and not removed", async () => {
    expect((await moderateRule(after))?.with_check).toBe(CLEAR_AND_KEPT);
  });

  it("changes nothing else on photos' rules: the same rules, and the same USING part, roles and command", async () => {
    const strip = (rules: Awaited<ReturnType<typeof photoRules>>) => rules.map(({ with_check: _, ...rest }) => rest);
    expect(strip(await photoRules(after))).toEqual(strip(await photoRules(before)));
    const others = async (db: PGlite) => (await photoRules(db)).filter((rule) => rule.name !== "photos_moderate");
    expect(await others(after)).toEqual(await others(before));
  });

  it("touches no row, function or trigger, and no right on any other table", async () => {
    expect(await rowCounts(after)).toEqual(await rowCounts(before));
    const [was, now] = (await Promise.all([catalogue(before), catalogue(after)])) as {
      functions: unknown;
      triggers: unknown;
      rights: { on: string }[];
    }[];
    expect(now?.functions).toEqual(was?.functions);
    expect(now?.triggers).toEqual(was?.triggers);
    const elsewhere = (rights: { on: string }[] = []) => rights.filter((right) => !TIDY_RELATIONS.includes(right.on as never));
    expect(elsewhere(now?.rights)).toEqual(elsewhere(was?.rights));
  });
});

describe("nothing the app does breaks", () => {
  it("leaves out only the three flows tied to another world's seed", () => {
    expect(SEED_BOUND_FLOWS.every((name) => [...MEMBER_FLOWS, ...SERVER_FLOWS].some((flow) => flow.name === name))).toBe(true);
    expect(SEED_BOUND_FLOWS).toHaveLength(3);
  });

  describe.each(["before", "after"] as const)("%s the migration", (when) => {
    const world = () => (when === "before" ? before : after);
    const flows = [...MEMBER_FLOWS, ...SERVER_FLOWS].filter((flow) => !SEED_BOUND_FLOWS.includes(flow.name));
    it.each(flows.map((flow) => [flow.name, flow] as const))("%s", async (_, flow) => {
      expect(await runFlow(world(), flow)).toEqual(expectedOutcome(flow));
    });

    it.each(GUESS_STATEMENTS)("the server, for a family-link guess: %s", async (sql) => {
      expect(await refusalOf(world(), "service", sql)).toBe("ran");
    });
  });
});

describe("after the migration", () => {
  it.each(TIDY_REFUSED.map((refused) => [refused.as, refused.sql] as const))("%s may not: %s", async (actor, sql) => {
    expect(await refusalOf(after, actor, sql)).toBe("42501");
  });
});

describe("the rollback, run twice", () => {
  it("gives back exactly the rights and the rule there were before", async () => {
    for (const relation of TIDY_RELATIONS) expect(await rightsOn(undone, relation)).toBe(await rightsOn(before, relation));
    expect(await photoRules(undone)).toEqual(await photoRules(before));
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });
});

// Every migration in the folder, this one and any later one: a later change to who may use these two tables, or to
// photos_moderate, must update the audit and this test too.
describe("every migration so far", () => {
  it.each(SERVER_ONLY_TABLES)("%s has exactly the audit's columns", async (table) => {
    const { rows } = await latest.query<{ name: string }>(
      `select attname as name from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped`,
      [`public.${table}`],
    );
    expect(rows.map((row) => row.name).sort()).toEqual([...COLUMNS[table]].sort());
  });

  it.each(SERVER_ONLY_TABLES)("%s shows exactly the rights the audit lists", async (table) => {
    expect(await rightsOn(latest, table)).toBe(expectedRights(table));
  });

  it("photos_moderate lets through only a release", async () => {
    expect((await moderateRule(latest))?.with_check).toBe(CLEAR_AND_KEPT);
  });
});
