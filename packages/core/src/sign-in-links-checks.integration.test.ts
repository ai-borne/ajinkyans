import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callers, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { linksDown, linksPost, linksPre, linksUp, openSignInLinksWorld } from "./sign-in-links-fixture";

// These two are run by hand around the migration, so they have to notice when it is not whole.
let before: PGlite;
let after: PGlite;
let kept: string[];

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openSignInLinksWorld({ migrated: false })));
  kept = keep(await runChecks(after, linksPre()));
  await after.exec(linksUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

async function failingAfter(db: PGlite, check: string, change: string) {
  let rows: number[] = [];
  await story(db, async () => {
    await db.exec(change);
    rows = (await db.query<{ n: number; ok: boolean | null }>(check)).rows.filter(({ ok }) => ok === false).map(({ n }) => n);
  });
  return rows;
}

describe("the checks around connecting a second sign-in", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [linksPre(), linksPost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, linksPre()), await runChecks(after, linksPost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([5, 7]);
    expect(kept).toHaveLength(3);
    expect(keep(post)).toEqual(kept);
    expect(kept[0]).toMatch(/: google=\d+$/);
  });

  it("the pre-check says so once the migration is applied, or when the role in use could not put the guard there", async () => {
    expect(failing(await runChecks(after, linksPre()))).toEqual([1, 2]);
    const lesser = "create role lesser; grant select on auth.identities, public.profiles to lesser; grant usage on schema auth, public to lesser; set local role lesser";
    expect(await failingAfter(before, linksPre(), lesser)).toEqual([3, 4]);
  });

  it("the post-check says so when it has not been applied", async () => {
    expect(failing(await runChecks(before, linksPost()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it.each([
    [`alter table auth.identities disable trigger identities_guard_link`, [1, 7]],
    [`create trigger another before insert on auth.identities for each row execute function public.guard_sign_in_link()`, [7]],
    [`alter function public.guard_sign_in_link() security invoker`, [2]],
    [`alter function public.ask_sign_in_link(text) set search_path = public`, [2]],
    [`grant execute on function public.guard_sign_in_link() to authenticated`, [3]],
    [`grant execute on function public.ask_sign_in_link(text) to anon`, [3]],
    [`revoke execute on function public.ask_sign_in_link(text) from authenticated`, [3]],
    [`grant select on public.sign_in_links to authenticated`, [4]],
    [`alter table public.sign_in_links disable row level security`, [4]],
    [`alter table public.sign_in_links drop constraint sign_in_links_member_id_fkey`, [5]],
    [`alter table public.sign_in_links drop constraint sign_in_links_provider`, [5]],
    [`create role held_back; grant create on schema public to held_back; alter function public.guard_sign_in_link() owner to held_back`, [6]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, linksPost(), change)).toEqual(rows);
  });

  it("the KEEP rows show a sign-in that was added or lost", async () => {
    await story(before, async () => {
      await before.query(`delete from auth.identities where user_id = $1`, [callers.member]);
      const rows = (await before.query<{ check: string; ok: null; detail: string; n: number }>(linksPre())).rows;
      expect(keep(rows)[1]).toMatch(/none=1$/);
    });
  });

  it("the pre-check is content again after the rollback", async () => {
    expect(await failingAfter(after, linksPre(), linksDown())).toEqual([]);
  });
});
