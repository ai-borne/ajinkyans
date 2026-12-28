import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { joinSchoolSql, renameSql, tableRules } from "./clean-text-fixture";
import { down, failingAfter, openWorld, post, pre, rowsAfter, up } from "./phase-19b-fixture";
import { actAs, callers, codeOf, people, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { displayNameFromSignIn, usernameSchema } from "./schemas";

// Two members must not carry names that look the same on the screen. A browser shows several spaces as one, so they are saved as one,
// by the app and by the database alike, and the rule that no name is taken twice then holds for what people see.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([openWorld("names", { migrated: false }), openWorld("names", { migrated: true })]);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

const savedName = (db: PGlite, sql: string, who: string) => {
  let name = "";
  return story(db, async () => {
    await actAs(db, who === callers.newcomer ? "newcomer" : "member", sql);
    name = (await db.query<{ username: string }>("select username from public.profiles where id = $1", [who])).rows[0]!.username;
  }).then(() => name);
};

describe("several spaces in a name", () => {
  it.each([["Mira  Joshi", "Mira Joshi"], ["Mira    S.   Joshi", "Mira S. Joshi"], ["  Mira  Joshi ", "Mira Joshi"], ["Mira Joshi", "Mira Joshi"]])(
    "%j is saved as %j by the app, and by the database when the app is not asked",
    async (typed, saved) => {
      expect(usernameSchema.parse(typed)).toBe(saved);
      // The app takes the spaces at the ends away; the database refuses them, as before.
      const sent = typed.trim();
      expect(await savedName(after, renameSql(sent), callers.member)).toBe(saved);
      expect(await savedName(after, joinSchoolSql(sent), callers.newcomer)).toBe(saved);
    },
  );

  it("do not make a taken name free, however it is written", async () => {
    await story(after, async () => {
      await after.exec(renameSql("Ravi Patil", people.ravi));
      expect(await codeOf(actAs(after, "member", renameSql("ravi   PATIL")))).toBe("23505");
    });
  });

  it("count as one for the length, in both places", async () => {
    const long = `${"a".repeat(20)}     ${"b".repeat(19)}`;
    expect(usernameSchema.parse(long)).toHaveLength(40);
    expect(await savedName(after, renameSql(long), callers.member)).toHaveLength(40);
    expect(usernameSchema.safeParse(`${"a".repeat(20)}  ${"b".repeat(20)}`).success).toBe(false);
  });

  it("from Google or Apple are treated the same, with any blank they use", () => {
    expect(displayNameFromSignIn("Mira \u00A0 Joshi")).toBe("Mira Joshi");
  });
});

describe("the migration", () => {
  it("is safe to run twice, and its rollback leaves the database as it was", async () => {
    const db = await openWorld("names", { migrated: true });
    await db.exec(up("names"));
    await db.exec(down("names"));
    await db.exec(down("names"));
    expect(await catalogue(db)).toEqual(await catalogue(before));
    expect(await tableRules(db)).toEqual(await tableRules(before));
    await db.close();
  }, 120_000);

  it("stops and changes nothing when a saved name would have to change: that is for Sunil to decide", async () => {
    await story(before, async () => {
      await before.exec(renameSql("Mira  Joshi"));
      expect(await codeOf(before.exec(up("names")))).toBe("23514");
    });
  });
});

describe("the checks around it", () => {
  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre("names"), post("names")]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre("names")), await runChecks(after, post("names"))];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([3, 3]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(2);
    expect(failing(await runChecks(after, pre("names")))).toEqual([1]);
    expect(failing(await runChecks(before, post("names")))).toEqual([1, 2]);
  });

  it("the pre-check lists a name that would change, and one that would then be taken twice", async () => {
    const alone = await rowsAfter(before, pre("names"), renameSql("Mira  Joshi"));
    expect(failing(alone)).toEqual([2]);
    expect(alone[1]!.detail).toBe(`1 to change: ${people.mira}: "Mira  Joshi" becomes "Mira Joshi"`);
    const twice = await rowsAfter(before, pre("names"), `${renameSql("Mira  Joshi")}; ${renameSql("mira joshi", people.ravi)}`);
    expect(failing(twice)).toEqual([2, 3]);
    expect(twice[2]!.detail).toBe(`1 taken twice: "mira joshi" by ${people.ravi}, ${people.mira}`);
  });

  it.each([
    ["alter table public.profiles disable trigger profiles_one_space", [1]],
    ["alter table public.profiles drop constraint profiles_username_one_space", [2]],
    ["grant execute on function public.one_space_in_name() to authenticated", [3]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post("names"), change)).toEqual(rows);
  });
});
