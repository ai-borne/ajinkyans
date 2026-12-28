import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { down, failingAfter, openWorld, post, pre, up } from "./phase-19b-fixture";
import { callers, codeOf, people, runAs, story, type Caller } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// A vouch is written by the server alone, after its own look at the session and its own check that a person is there. So the database
// takes one from nobody else, and still holds every rule about who may vouch for whom.
let before: PGlite;
let after: PGlite;
let closed: PGlite;
const HASH = "b".repeat(64);
const vouchSql = (voucher: string, subject: string, hash = HASH) => `select public.vouch_by_server('${voucher}', '${subject}', '${hash}')`;
const members = ["visitor", "newcomer", "pending", "member", "admin"] as Caller[];

beforeAll(async () => {
  [before, after, closed] = await Promise.all([
    openWorld("vouch", { migrated: false }),
    openWorld("vouch", { migrated: true }),
    openWorld("close", { migrated: true }),
  ]);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after, closed].map((db) => db?.close()));
});

describe("a vouch the server writes", () => {
  it("opens the archive to the member, and keeps who vouched and the hashed address", async () => {
    for (const db of [after, closed]) {
      await story(db, async () => {
        await db.exec("set local role service_role");
        await db.exec(vouchSql(people.mira, people.pending));
        await db.exec("reset role");
        const { rows } = await db.query(
          `select v.vouched_by, v.ip_hash, p.status from public.vouches v join public.profiles p on p.id = v.subject_id where p.id = $1`,
          [people.pending],
        );
        expect(rows).toEqual([{ vouched_by: people.mira, ip_hash: HASH, status: "vouched" }]);
      });
    }
  });

  it.each([
    ["for yourself", vouchSql(people.mira, people.mira), "you cannot vouch for yourself"],
    ["by one who is not vouched yet", vouchSql(people.pending, people.mira), "only a vouched alumnus can vouch"],
    ["by nobody", `select public.vouch_by_server(null, '${people.pending}', '${HASH}')`, "only a vouched alumnus can vouch"],
    ["twice", vouchSql(people.mira, people.ravi), "already vouched"],
    ["for somebody who is not there", vouchSql(people.mira, "00000000-0000-4000-8000-00000000dead"), "profile not found"],
    ["without a real hash", vouchSql(people.mira, people.pending, "short"), "invalid ip hash"],
  ])("is refused %s", async (_, sql, words) => {
    await expect(runAs(closed, "server", sql)).rejects.toThrow(words);
  });
});

describe("a vouch from anybody else", () => {
  it.each(members)("a %s who calls the database directly is refused", async (as) => {
    expect(await codeOf(runAs(closed, as, vouchSql(callers.member, people.pending)))).toBe("42501");
    expect(await codeOf(runAs(closed, as, `insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values ('${people.pending}', '${callers.member}', '5004', '${HASH}')`))).toBe("42501");
  });

  it("the way the app used before is there until the new app is live, and then gone for everybody", async () => {
    const old = `select public.vouch_for('${people.pending}', '${HASH}')`;
    expect(await codeOf(runAs(after, "member", old))).toBe("ran");
    for (const as of [...members, "server"] as (Caller | "server")[]) expect(await codeOf(runAs(closed, as, old))).toBe("42883");
  });
});

describe("the two migrations", () => {
  it.each(["vouch", "close"] as const)("%s is safe to run twice, and its rollback leaves the database as it was", async (step) => {
    const [was, now] = await Promise.all([openWorld(step, { migrated: false }), openWorld(step, { migrated: true })]);
    await now.exec(up(step));
    await now.exec(down(step));
    await now.exec(down(step));
    expect(await catalogue(now)).toEqual(await catalogue(was));
    await Promise.all([was.close(), now.close()]);
  }, 120_000);
});

describe("the checks around them", () => {
  it.each([["vouch", 2, 3], ["close", 2, 2]] as const)("%s: only read, say ok, and carry the same KEEP rows", async (step, inPre, inPost) => {
    const db = await openWorld(step, { migrated: false });
    for (const sql of [pre(step), post(step)]) onlyReads(sql);
    const first = await runChecks(db, pre(step));
    expect([failing(first), oks(first).length]).toEqual([[], inPre]);
    expect(failing(await runChecks(db, post(step)))).toContain(1);
    await db.exec(up(step));
    const last = await runChecks(db, post(step));
    expect([failing(last), oks(last).length]).toEqual([[], inPost]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(2);
    expect(failing(await runChecks(db, pre(step)))).toContain(1);
    await db.close();
  }, 120_000);

  it.each([
    [`alter function public.vouch_by_server(uuid, uuid, text) security invoker`, [1]],
    [`grant execute on function public.vouch_by_server(uuid, uuid, text) to authenticated`, [2]],
    [`revoke execute on function public.vouch_by_server(uuid, uuid, text) from service_role`, [2]],
    [`grant insert on public.vouches to authenticated`, [3]],
  ])("the first post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post("vouch"), change)).toEqual(rows);
  });

  it("the second pre-check stops when the new way is not there, and its post-check notices an old way that came back", async () => {
    expect(await failingAfter(after, pre("close"), down("vouch"))).toEqual([2]);
    expect(await failingAfter(closed, post("close"), down("close"))).toEqual([1]);
    expect(await failingAfter(closed, post("close"), `grant execute on function public.vouch_by_server(uuid, uuid, text) to anon`)).toEqual([2]);
  });
});
