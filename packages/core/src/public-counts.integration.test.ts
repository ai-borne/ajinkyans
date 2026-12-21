import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { people } from "./base-table-rights-fixture";
import {
  callers,
  countsShapeSql,
  countsSql,
  countsUp,
  demote,
  everyonePending,
  everyTableRightSql,
  expected,
  exists,
  openCountsWorld,
  refusal,
  runAs,
  vouching,
  type Caller,
  type Counts,
} from "./public-counts-fixture";

// Phase 12: public_counts() gives anyone, signed in or not, two whole numbers and nothing else: how many members can
// open the archive now (the same rule as is_vouched()) and how many pass-out years they cover. The figures are the
// database's own; nothing is added, rounded or kept. No right on any table changes.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openCountsWorld({ migrated: false })));
  await after.exec(countsUp());
  await after.exec(countsUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

const counts = async (db: PGlite, as: Caller, setup = "") => runAs<Counts>(db, as, countsSql, setup);
const everyCaller = Object.keys(callers) as Caller[];

describe("on the database as it is live", () => {
  it("there is no public_counts yet", async () => {
    expect(await exists(before)).toBe(false);
  });
});

describe("the counts", () => {
  it("are the vouched members and their batches while vouching is on, for every kind of caller", async () => {
    for (const as of everyCaller) {
      expect({ as, rows: await counts(after, as, vouching(true)) }).toEqual({ as, rows: [expected.vouchingOn] });
    }
  });

  it("are every profile and its batch while vouching is off, for every kind of caller", async () => {
    for (const as of everyCaller) {
      expect({ as, rows: await counts(after, as, vouching(false)) }).toEqual({ as, rows: [expected.vouchingOff] });
    }
  });

  it("leave out pending members while vouching is on, and a batch only they are in", async () => {
    const [on] = await counts(after, "visitor", vouching(true));
    expect(on?.alumni).toBe(expected.vouchingOff.alumni - 2);
    expect(on?.batches).toBe(expected.vouchingOff.batches - 2);
  });

  it("follow the database at once: a member who loses their place stops counting, and so does a batch left empty", async () => {
    expect(await counts(after, "visitor", `${vouching(true)}${demote(people.leaver)}`)).toEqual([{ alumni: 4, batches: 3 }]);
    expect(await counts(after, "visitor", `${vouching(true)}${demote(people.ravi)}`)).toEqual([{ alumni: 4, batches: 4 }]);
  });

  it("are one row of two zeros when nobody can open the archive", async () => {
    expect(await counts(after, "visitor", `${vouching(true)}${everyonePending}`)).toEqual([{ alumni: 0, batches: 0 }]);
  });

  it("are exactly two whole numbers, named alumni and batches", async () => {
    const [row] = await counts(after, "visitor");
    expect(Object.keys(row ?? {})).toEqual(["alumni", "batches"]);
    expect(Object.values(row ?? {}).every((value) => Number.isInteger(value))).toBe(true);
  });
});

describe("public_counts in the catalogue", () => {
  it("runs as its owner with an empty search_path, reads only, takes nothing and returns two integers", async () => {
    const { rows } = await after.query<Record<string, unknown>>(countsShapeSql);
    expect(rows[0]).toMatchObject({
      definer: true,
      volatility: "s",
      config: ['search_path=""'],
      args: "",
      result: "TABLE(alumni integer, batches integer)",
    });
  });

  it("may be called by visitors and signed-in members only: not the server's key, not every role", async () => {
    const { rows } = await after.query<{ callers: string }>(countsShapeSql);
    expect(rows[0]?.callers).toBe("anon=X authenticated=X");
    expect(await refusal(after, "server", countsSql)).toBe("42501");
  });

  it("holds no number of its own, so nothing can be added to the real figures", async () => {
    const { rows } = await after.query<{ body: string }>(countsShapeSql);
    expect(rows[0]?.body).not.toMatch(/\d/);
  });
});

describe("what a visitor can reach", () => {
  it("is the two counts and still no profile, nor any column of one", async () => {
    expect(await counts(after, "visitor")).toHaveLength(1);
    for (const sql of [`select count(*) from public.profiles`, `select passout_year from public.profiles`]) {
      expect(await refusal(after, "visitor", sql)).toBe("42501");
    }
  });

  it("is no list of members through the counts: the function takes no argument to filter by", async () => {
    expect(await refusal(after, "visitor", `select * from public.public_counts(1998)`)).toBe("42883");
  });
});

describe("the migration", () => {
  it("changes no right on any table, view or sequence", async () => {
    const rights = async (db: PGlite) => (await db.query<{ rights: unknown }>(everyTableRightSql)).rows[0]?.rights;
    expect(await rights(after)).toEqual(await rights(before));
  });

  it("changes no row", async () => {
    const profiles = `select json_agg(json_build_object('id', id, 's', status, 'y', passout_year) order by id) as p from public.profiles`;
    expect((await after.query(profiles)).rows).toEqual((await before.query(profiles)).rows);
  });
});
