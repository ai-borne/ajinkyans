import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { endSql, openKeptWorld, sessionNo, signedIn } from "./kept-photos-fixture";
import { callers, codeOf, runAs, story } from "./posts-fixture";
import { asServer } from "./remove-tags-fixture";

// A sign-out that is finished later ends every sign-in from before it was pressed, and none that began since.
let db: PGlite;
beforeAll(async () => {
  db = await openKeptWorld("migrated");
}, 180_000);
afterAll(() => db?.close());

const open = async () => (await db.query<{ id: string }>("select id from auth.sessions order by id")).rows.map(({ id }) => id);
/** What is still open after the sign-ins `there` and what the server asks, and what it was told each time. */
async function after(there: string, asks: readonly string[]) {
  let left: string[] = [];
  const told: unknown[] = [];
  await story(db, async () => {
    await db.exec("delete from auth.sessions;" + there);
    for (const sql of asks) told.push((await asServer<{ done: boolean }>(db, sql))[0]!.done);
    left = await open();
    expect((await db.query<{ n: number }>("select count(*)::int as n from auth.refresh_tokens")).rows[0]!.n, "what renews a sign-in goes with it").toBe(left.length * 2);
  });
  return { left, told };
}
const PRESSED = { given: 70, left: 60 };

describe("finishing a sign-out", () => {
  it("ends every sign-in of that member from before it, on every device, and none that began since", async () => {
    const there = signedIn(1, "member", 300) + signedIn(2, "member", 61) + signedIn(3, "member", 59) + signedIn(4, "uploader", 300);
    expect(await after(there, [endSql("member", 1, PRESSED)])).toEqual({ left: [sessionNo(3), sessionNo(4)], told: [true] });
  });

  it("does nothing more when it is asked again", async () => {
    const there = signedIn(1, "member", 300) + signedIn(3, "member", 59);
    const again = endSql("member", 1, PRESSED);
    expect(await after(there, [again, again])).toEqual({ left: [sessionNo(3)], told: [true, true] });
  });

  it("reaches, for a pass whose own sign-in is over, no further than the time that pass was given", async () => {
    const there = signedIn(2, "member", 71) + signedIn(3, "member", 65);
    expect((await after(there, [endSql("member", 1, PRESSED)])).left).toEqual([sessionNo(3)]);
    expect((await after(signedIn(4, "uploader", 71), [endSql("member", 4, PRESSED)])).left).toEqual([sessionNo(4)]);
  });

  it("ends the sign-in it was pressed in, whatever the clocks of two machines say", async () => {
    expect((await after(signedIn(1, "member", 60), [endSql("member", 1, { given: 60, left: 61 })])).left).toEqual([]);
  });

  it("does not reach into the future", async () => {
    await story(db, async () => {
      await db.exec(signedIn(1, "member", 5));
      await db.exec(`insert into auth.sessions (id, user_id, created_at) values ('${sessionNo(2)}', '${callers.member}', now() + interval '1 day')`);
      await asServer(db, endSql("member", 1, { given: 5, left: -100_000 }));
      expect(await open()).toEqual([sessionNo(2)]);
    });
  });

  it("wants to be told everything", async () => {
    for (const missing of ["null, gen_random_uuid(), now(), now()", "gen_random_uuid(), null, now(), now()", "gen_random_uuid(), gen_random_uuid(), null, now()", "gen_random_uuid(), gen_random_uuid(), now(), null"]) {
      expect(await codeOf(runAs(db, "server", `select public.end_sign_ins(${missing})`)), missing).toBe("22023");
    }
  });

  it("is the server's alone: a visitor, a member and an admin are refused, for themselves too", async () => {
    for (const as of ["visitor", "member", "admin"] as const) {
      for (const whose of ["member", "admin"] as const) expect(await codeOf(runAs(db, as, endSql(whose, 1, PRESSED))), as).toBe("42501");
    }
  });
});
