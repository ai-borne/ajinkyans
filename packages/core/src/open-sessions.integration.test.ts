import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readSupabase } from "./definer-chain-fixture";
import { failingAfter, openWorld } from "./phase-19b-fixture";
import { codeOf, people, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { SESSION_ENDED_CODE } from "./database-refusals";

// Signing out ends the session in the sign-in service. The database asks, before every request a member's pass makes, whether that
// session is still open, so the pass is worth nothing from that moment on, whatever time is left on it.
const NAME = "20270102120000_open_sessions_only";
const [up, down, pre, post] = [`migrations/${NAME}.sql`, `rollbacks/${NAME}.down.sql`, `checks/${NAME}.pre.sql`, `checks/${NAME}.post.sql`].map(readSupabase) as [string, string, string, string];
const SESSION = "00000000-0000-4000-8000-0000000005e5";
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([openWorld("close", { migrated: true }), openWorld("close", { migrated: true })]);
  await after.exec(up);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

type Pass = { role: string; sub?: string; session_id?: string };
const MIRA: Pass = { role: "authenticated", sub: people.mira, session_id: SESSION };

/** What the check says of a pass, run as the role the request runs as, with the sessions `open` first. */
async function asked(pass: Pass | null, open = "") {
  let code = "";
  await story(after, async () => {
    await after.exec(open);
    await after.query(`select set_config('request.jwt.claims', $1, true)`, [pass ? JSON.stringify(pass) : ""]);
    await after.exec(`set local role ${pass?.role ?? "anon"}`);
    code = await codeOf(after.query("select public.refuse_ended_session()"));
  });
  return code;
}
const opened = (member: string, until = "null") => `insert into auth.sessions (id, user_id, not_after) values ('${SESSION}', '${member}', ${until})`;

describe("a request with a member's pass", () => {
  it("goes on while the session is open", async () => {
    expect(await asked(MIRA, opened(people.mira))).toBe("ran");
    expect(await asked(MIRA, opened(people.mira, "now() + interval '1 day'"))).toBe("ran");
  });

  it("is refused as signed out once the session is gone, is past its end, is another member's, or is not named", async () => {
    expect(SESSION_ENDED_CODE).toBe("PT401");
    expect(await asked(MIRA)).toBe(SESSION_ENDED_CODE);
    expect(await asked(MIRA, opened(people.mira, "now() - interval '1 minute'"))).toBe(SESSION_ENDED_CODE);
    expect(await asked(MIRA, opened(people.ravi))).toBe(SESSION_ENDED_CODE);
    expect(await asked({ role: "authenticated", sub: people.mira }, opened(people.mira))).toBe(SESSION_ENDED_CODE);
  });

  it("leaves visitors and the server alone: neither has a session", async () => {
    for (const pass of [null, { role: "anon" }, { role: "service_role" }]) expect(await asked(pass)).toBe("ran");
  });
});

describe("the change and its checks", () => {
  it("asks before every request, and the undo stops asking", async () => {
    const setting = async () => (await after.query<{ rolconfig: string[] | null }>("select rolconfig from pg_roles where rolname = 'authenticator'")).rows[0]!.rolconfig;
    expect(await setting()).toEqual(["pgrst.db_pre_request=public.refuse_ended_session"]);
    await story(after, async () => {
      await after.exec(up);
      await after.exec(down);
      expect(await setting()).toBeNull();
      await after.exec(down);
    });
  });

  it("only read, say ok, and carry the same KEEP rows", async () => {
    for (const sql of [pre, post]) onlyReads(sql);
    const [first, last] = [await runChecks(before, pre), await runChecks(after, post)];
    expect([failing(first), failing(last)]).toEqual([[], []]);
    expect([oks(first).length, oks(last).length]).toEqual([3, 3]);
    expect(keep(last)).toEqual(keep(first));
    expect(keep(last)).toHaveLength(1);
    expect(failing(await runChecks(after, pre))).toEqual([1, 2]);
    expect(await failingAfter(after, pre, down)).toEqual([]);
    expect(failing(await runChecks(before, post))).toEqual([1, 2, 3]);
  });

  it.each([
    [up.replace("s.user_id", "s.id"), [1]],
    ["alter function public.refuse_ended_session() security invoker", [1]],
    ["revoke execute on function public.refuse_ended_session() from anon", [2]],
    ["alter role authenticator reset pgrst.db_pre_request", [3]],
    ["alter role authenticator set pgrst.db_pre_request = 'public.vouching_enabled'", [3]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, post, change)).toEqual(rows);
  });
});
