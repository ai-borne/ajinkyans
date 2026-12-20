import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE_TABLES, expectedRights } from "./base-table-rights";
import {
  SEQUENCE_TODAY,
  TABLE_WIDE_TODAY,
  allRights,
  baseRightsDown,
  baseRightsUp,
  openBaseRightsWorld,
  rightsOn,
  sequenceRights,
} from "./base-table-rights-fixture";

// Each role keeps only the rights the app uses on the five oldest tables, and the sequence behind family-link guesses
// is left to its owner. Run twice, the migration and its rollback each end where one run does.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openBaseRightsWorld({ migrated: false })));
  await after.exec(baseRightsUp());
  await after.exec(baseRightsUp());
  await undone.exec(baseRightsUp());
  await undone.exec(baseRightsDown());
  await undone.exec(baseRightsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("on the database as it is live (Supabase's default grants)", () => {
  it.each(BASE_TABLES)("%s shows the table-wide rights the earlier migrations left", async (table) => {
    expect((await rightsOn(before, table))?.startsWith(`${TABLE_WIDE_TODAY} | `)).toBe(true);
  });

  it("the guesses sequence shows the default rights", async () => {
    expect(await sequenceRights(before)).toBe(SEQUENCE_TODAY);
  });
});

describe("the migration, run twice", () => {
  it.each(BASE_TABLES)("leaves %s with exactly the rights the audit lists", async (table) => {
    expect(await rightsOn(after, table)).toBe(expectedRights(table));
  });

  it("leaves the guesses sequence to its owner alone", async () => {
    expect(await sequenceRights(after)).toBe(" | ");
  });
});

describe("the rollback, run twice", () => {
  it("gives back exactly the rights there were before", async () => {
    expect(await allRights(undone)).toEqual(await allRights(before));
  });
});
