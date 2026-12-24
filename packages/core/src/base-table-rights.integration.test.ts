import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUDIT_NOW, BASE_TABLES, BASE_TABLES_NOW, expectedRights } from "./base-table-rights";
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
import { openChainDb } from "./definer-chain-fixture";

// Each role keeps only the rights the app uses on the five oldest tables, and the sequence behind family-link guesses
// is left to its owner. Run twice, the migration and its rollback each end where one run does.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let latest: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openBaseRightsWorld({ migrated: false })));
  await after.exec(baseRightsUp());
  await after.exec(baseRightsUp());
  await undone.exec(baseRightsUp());
  await undone.exec(baseRightsDown());
  await undone.exec(baseRightsDown());
  latest = await openChainDb();
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone, latest].map((db) => db?.close()));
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

// Every migration in the folder, this one and any later one: a later migration that adds a column to one of the five
// tables, or changes who may use it, must update AUDIT_NOW too, or this fails. That keeps select * working for members.
describe("every migration so far", () => {
  it.each(BASE_TABLES_NOW)("%s has exactly the audit's columns", async (table) => {
    const { rows } = await latest.query<{ name: string }>(
      `select attname as name from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped order by attnum`,
      [`public.${table}`],
    );
    expect(rows.map((row) => row.name).sort()).toEqual([...AUDIT_NOW.columns[table]].sort());
  });

  it.each(BASE_TABLES_NOW)("%s still shows exactly the rights the audit lists", async (table) => {
    expect(await rightsOn(latest, table)).toBe(expectedRights(table, AUDIT_NOW));
  });
});
