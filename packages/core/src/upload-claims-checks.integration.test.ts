import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { claimsDown, claimsPost, claimsPre, claimsUp, openClaimsWorld } from "./upload-claims-fixture";

// Sunil runs these two by hand around the migration, so they have to notice when it is not whole.
let before: PGlite;
let after: PGlite;
let kept: string[];

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openClaimsWorld({ migrated: false })));
  kept = keep(await runChecks(after, claimsPre()));
  await after.exec(claimsUp());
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

describe("the checks around the upload count", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [claimsPre(), claimsPost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, claimsPre()), await runChecks(after, claimsPost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([4, 7]);
    expect(kept).toHaveLength(3);
    expect(keep(post)).toEqual(kept);
    expect(kept[0]).toMatch(/hour=22 day=23$/);
  });

  it("the pre-check says so once the migration is applied, or when a key could be used twice", async () => {
    expect(failing(await runChecks(after, claimsPre()))).toEqual([1, 2]);
    expect(await failingAfter(before, claimsPre(), `drop index public.photos_uploader_upload_key_key`)).toEqual([3]);
  });

  it("the post-check says so when it has not been applied", async () => {
    expect(failing(await runChecks(before, claimsPost()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it.each([
    [`alter table public.photos disable trigger photos_claim`, [1, 7]],
    [`alter function public.claim_upload(uuid) security invoker`, [2]],
    [`alter function public.take_upload_claim(uuid, uuid) set search_path = public`, [2]],
    [`grant execute on function public.upload_check_passed(uuid) to authenticated`, [3]],
    [`revoke execute on function public.claim_upload(uuid) from authenticated`, [3]],
    [`grant select on public.upload_claims to authenticated`, [4]],
    [`grant select (claimed_at) on public.upload_claims to authenticated`, [4]],
    [`alter table public.upload_claims disable row level security`, [4]],
    [`alter table public.upload_claims drop constraint upload_claims_member_id_fkey`, [5]],
    [`create role held_back; grant create on schema public to held_back; alter function public.claim_upload(uuid) owner to held_back`, [6]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, claimsPost(), change)).toEqual(rows);
  });

  it("the pre-check is content again after the rollback", async () => {
    expect(await failingAfter(after, claimsPre(), claimsDown())).toEqual([]);
  });
});
