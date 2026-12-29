import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { ADMIN_ACTIONS, ADMIN_RECORD_DAYS } from "./constants";
import { down, openWorld, up } from "./phase-19b-fixture";
import { actAs, burst, codeOf, crowd, people, photoNo, postOf, runAs, shots, story, uploadSql, type Caller } from "./posts-fixture";
import { openTagWorld } from "./remove-tags-fixture";

// What an admin did can be looked up later: who, what, on which item, and when. The database writes the line itself, so it is there
// whichever way the thing was done, and nobody can put a line right afterwards.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([openWorld("record", { migrated: false }), openWorld("record", { migrated: true })]);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

type Line = { action: string; done_by: string; admin_id: string | null; item_id: string | null; member_id: string | null };
const lines = async () =>
  (await after.query<Line>("select action, done_by, admin_id, item_id, member_id from public.admin_actions order by id")).rows;
const byAdmin = (action: string, item: string | null): Line => ({ action, done_by: "admin", admin_id: people.admin, item_id: item, member_id: null });
/** Everything a story leaves in the record. */
async function recorded(tell: () => Promise<unknown>) {
  let found: Line[] = [];
  await story(after, async () => {
    await tell();
    found = await lines();
  });
  return found;
}
const asServer = async (sql: string) => {
  await after.query("select set_config('request.jwt.claim.sub', '', true)");
  await after.exec("set local role service_role");
  await after.exec(sql);
  await after.exec("reset role");
};
const report = (photo: string) => `insert into public.photo_reports (photo_id, reporter_id, reason) values ('${photo}', '${people.mira}', 'other')`;
const first = burst[0]!;

describe("one line for each thing an admin does", () => {
  it("a held photograph released", async () => {
    const release = `update public.photos set moderation_status = 'clear' where id = '${shots.raviHeld}'`;
    expect(await recorded(() => actAs(after, "admin", release))).toEqual([byAdmin("photo_released", shots.raviHeld)]);
  });

  it("a photograph taken down, and a whole post taken down as one", async () => {
    expect(await recorded(() => actAs(after, "admin", `select public.remove_photo('${first}')`))).toEqual([byAdmin("photo_removed", first)]);
    const post = await postOf(after, first);
    expect(await recorded(() => actAs(after, "admin", `select public.remove_post('${post}')`))).toEqual([byAdmin("post_removed", post)]);
  });

  it("the last photograph of a post is still one photograph taken down", async () => {
    expect(await recorded(() => actAs(after, "admin", `select public.remove_photo('${shots.miraIn1998}')`))).toEqual([byAdmin("photo_removed", shots.miraIn1998)]);
  });

  it("reports decided either way, however many there were, and with nothing more for what the decision did", async () => {
    for (const remove of [true, false]) {
      const story = async () => {
        await after.exec(report(first));
        await after.exec(`insert into public.photo_reports (photo_id, reporter_id, reason) values ('${first}', '${people.leaver}', 'other')`);
        await actAs(after, "admin", `select public.resolve_photo_report('${first}', ${remove})`);
      };
      expect(await recorded(story)).toEqual([byAdmin(remove ? "report_removed" : "report_kept", first)]);
    }
  });

  it("a photograph three members reported goes back up with the decision, as one line", async () => {
    const story = async () => {
      await after.exec(`update public.photos set moderation_status = 'quarantined' where id = '${first}'; insert into public.photo_report_holds (photo_id) values ('${first}')`);
      await after.exec(report(first));
      await actAs(after, "admin", `select public.resolve_photo_report('${first}', false)`);
    };
    expect(await recorded(story)).toEqual([byAdmin("report_kept", first)]);
  });

  it("a new admin, made by the server or by hand, and nothing when they were one already", async () => {
    const line = (done_by: string): Line => ({ action: "admin_added", done_by, admin_id: null, item_id: null, member_id: people.mira });
    expect(await recorded(() => asServer(`select public.promote_founder('${people.mira}')`))).toEqual([line("server")]);
    const byHand = `select set_config('ajinkyans.privileged', '1', true); update public.profiles set role = 'admin' where id = '${people.mira}'`;
    expect(await recorded(() => after.exec(byHand))).toEqual([line("by_hand")]);
    expect(await recorded(() => asServer(`select public.promote_founder('${people.admin}')`))).toEqual([]);
  });

  it("the vouching switch, each way, and only when it moves", async () => {
    const line = (action: string): Line => ({ action, done_by: "by_hand", admin_id: null, item_id: null, member_id: null });
    const turn = (on: boolean) => `update public.app_flags set enabled = ${on} where key = 'vouching';`;
    expect((await recorded(() => after.exec(turn(false) + turn(false) + turn(true) + turn(false)))).slice(-2)).toEqual([line("vouching_on"), line("vouching_off")]);
    // With no switch at all vouching counts as on, so taking the row away turns it on.
    expect((await recorded(() => after.exec(`${turn(false)} delete from public.app_flags where key = 'vouching';`))).at(-1)).toEqual(line("vouching_on"));
  });

  it("uses every action the app knows, and no other, in the database as it is now", async () => {
    const now = await openTagWorld({ migrated: true });
    const { rows } = await now.query<{ rule: string }>("select pg_get_constraintdef(oid) as rule from pg_constraint where conname = 'admin_actions_action'");
    await now.close();
    expect([...rows[0]!.rule.matchAll(/'([a-z_]+)'/g)].map(([, name]) => name).sort()).toEqual([...ADMIN_ACTIONS].sort());
  });
});

describe("no line for what is not an admin's doing", () => {
  it("a member's own post, an admin's own photograph, or the automatic check", async () => {
    const post = await postOf(after, first);
    expect(await recorded(() => actAs(after, "uploader", `select public.remove_post('${post}')`))).toEqual([]);
    const own = async () => {
      await after.exec(uploadSql(photoNo(60), people.admin, null));
      await actAs(after, "admin", `select public.remove_photo('${photoNo(60)}')`);
    };
    expect(await recorded(own)).toEqual([]);
    const check = async () => {
      await after.exec(`update public.photos set moderation_status = 'pending' where id = '${first}'`);
      await asServer(`update public.photos set moderation_status = 'clear' where id = '${first}'`);
    };
    expect(await recorded(check)).toEqual([]);
  });

  it("anything that was refused", async () => {
    await story(after, async () => {
      await actAs(after, "member", `select public.remove_photo('${crowd[0]}')`);
      expect(await lines()).toEqual([]);
    });
  });
});

describe("a line stays as it was written", () => {
  const setup = `insert into public.admin_actions (action, done_by, admin_id, item_id) values ('photo_removed', 'admin', '${people.admin}', '${first}');`;
  const others = ["visitor", "newcomer", "pending", "member", "uploader"] as Caller[];

  it.each([...others, "admin", "server"] as (Caller | "server")[])("a %s can add, change and delete none", async (as) => {
    for (const sql of [
      "insert into public.admin_actions (action, done_by) values ('photo_removed', 'admin')",
      "update public.admin_actions set item_id = null",
      "delete from public.admin_actions",
      "truncate public.admin_actions",
    ]) expect(await codeOf(runAs(after, as, sql, setup))).toBe("42501");
  });

  it("not even by hand in the database, until it is old", async () => {
    for (const sql of [
      "update public.admin_actions set item_id = null",
      `update public.admin_actions set admin_id = null`,
      `update public.admin_actions set admin_id = '${people.mira}'`,
      "delete from public.admin_actions",
      "truncate public.admin_actions",
    ]) await story(after, async () => {
      await after.exec(setup);
      expect(await codeOf(after.exec(sql))).toBe("42501");
    });
  });

  it("only an admin can read it", async () => {
    const read = "select action from public.admin_actions";
    expect(await runAs(after, "admin", read, setup)).toEqual([{ action: "photo_removed" }]);
    for (const as of ["newcomer", "pending", "member", "uploader"] as Caller[]) expect(await runAs(after, as, read, setup)).toEqual([]);
    for (const as of ["visitor", "server"] as const) expect(await codeOf(runAs(after, as, read, setup))).toBe("42501");
  });
});

describe("when an account is deleted", () => {
  it("the line stays, without the admin who left or the member who was made one", async () => {
    await story(after, async () => {
      await asServer(`select public.promote_founder('${people.mira}')`);
      await actAs(after, "member", `select public.remove_photo('${first}')`);
      expect((await lines())[1]).toEqual({ ...byAdmin("photo_removed", first), admin_id: people.mira });
      await after.query("delete from auth.users where id = $1", [people.mira]);
      expect(await lines()).toEqual([
        { action: "admin_added", done_by: "server", admin_id: null, item_id: null, member_id: null },
        { ...byAdmin("photo_removed", first), admin_id: null },
      ]);
    });
  });

  it("nothing in a line names anybody or says what was written", async () => {
    const { rows } = await after.query<{ name: string }>(
      "select attname as name from pg_attribute where attrelid = 'public.admin_actions'::regclass and attnum > 0 order by attnum",
    );
    expect(rows.map(({ name }) => name)).toEqual(["id", "happened_at", "action", "done_by", "admin_id", "item_id", "member_id"]);
  });
});

describe("after a year", () => {
  const aged = (days: number) => `insert into public.admin_actions (action, done_by, happened_at) values ('vouching_on', 'by_hand', now() - interval '${days} days');`;

  it("the daily job forgets a line, and not a day before", async () => {
    await story(after, async () => {
      await after.exec(aged(ADMIN_RECORD_DAYS + 1) + aged(ADMIN_RECORD_DAYS - 1));
      await after.exec("set local role service_role");
      expect((await after.query("select public.forget_old_admin_actions() as n")).rows).toEqual([{ n: 1 }]);
      await after.exec("reset role");
      expect(await lines()).toHaveLength(1);
    });
  });

  it.each(["visitor", "member", "admin"] as Caller[])("a %s cannot ask for it", async (as) => {
    expect(await codeOf(runAs(after, as, "select public.forget_old_admin_actions()"))).toBe("42501");
  });
});

describe("the migration", () => {
  it("is safe to run twice and keeps the lines, and its rollback leaves the database as it was", async () => {
    const db = await openWorld("record", { migrated: true });
    await db.exec("update public.app_flags set enabled = not enabled where key = 'vouching'");
    await db.exec(up("record"));
    expect((await db.query("select action from public.admin_actions")).rows).toHaveLength(1);
    await db.exec(down("record"));
    await db.exec(down("record"));
    expect(await catalogue(db)).toEqual(await catalogue(before));
    await db.close();
  }, 120_000);
});
