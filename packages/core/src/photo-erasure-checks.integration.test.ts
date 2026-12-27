import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { erasureDown, erasurePost, erasurePre, erasureUp, noneRemoved, openErasureWorld, removedAgo } from "./photo-erasure-fixture";
import { burst, people, story } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// Sunil runs these two by hand around the migration, so they have to notice when it is not whole.
let before: PGlite;
let after: PGlite;
let kept: string[];

beforeAll(async () => {
  [before, after] = await Promise.all([1, 2].map(() => openErasureWorld({ migrated: false })));
  kept = keep(await runChecks(after, erasurePre()));
  await after.exec(erasureUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

type Row = { n: number; ok: boolean | null; detail: string };
async function rowsAfter(db: PGlite, check: string, change: string) {
  let rows: Row[] = [];
  await story(db, async () => {
    await db.exec(change);
    rows = (await db.query<Row>(check)).rows;
  });
  return rows;
}
const failingAfter = async (db: PGlite, check: string, change: string) =>
  (await rowsAfter(db, check, change)).filter(({ ok }) => ok === false).map(({ n }) => n);

describe("the checks around erasing removed photographs", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [erasurePre(), erasurePost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, erasurePre()), await runChecks(after, erasurePost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([3, 6]);
    expect(kept).toHaveLength(3);
    expect(keep(post)).toEqual(kept);
  });

  it("say how many the app will erase on its first day, so that nobody is surprised", async () => {
    const [one, two, three] = burst as [string, string, string];
    const setup = noneRemoved + removedAgo(one, 8, "uploader_id") + removedAgo(two, 8, `'${people.mira}'`) + removedAgo(three, 181, "null");
    for (const [db, check, row] of [[before, erasurePre(), 5], [after, erasurePost(), 8]] as const) {
      expect((await rowsAfter(db, check, setup)).find(({ n }) => n === row)?.detail).toBe("by their member=1 taken down=1");
    }
  });

  it("the pre-check says so once the migration is applied, or when a removal has no time of its own", async () => {
    expect(failing(await runChecks(after, erasurePre()))).toEqual([1]);
    expect(await failingAfter(before, erasurePre(), removedAgo(burst[0]!, -1, "uploader_id"))).toEqual([2]);
  });

  it("the post-check says so when it has not been applied", async () => {
    expect(failing(await runChecks(before, erasurePost()))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it.each([
    [`alter function public.removed_photo_ids(integer) security invoker`, [1]],
    [`alter function public.note_photos_erased(uuid[]) set search_path = public`, [1]],
    [erasureUp().replace("interval '7 days'", "interval '0 days'"), [1]],
    [`grant execute on function public.removed_photo_ids(integer) to authenticated`, [2]],
    [`grant execute on function public.note_photos_erased(uuid[]) to anon`, [2]],
    [`revoke execute on function public.note_photos_erased(uuid[]) from service_role`, [2]],
    [`grant select on public.erased_photos to authenticated`, [3]],
    [`grant insert (photo_id) on public.erased_photos to service_role`, [3]],
    [`alter table public.erased_photos disable row level security`, [3]],
    [`alter table public.erased_photos drop constraint erased_photos_photo_id_fkey`, [4]],
    [`drop index public.photos_removed_at_idx`, [5]],
    [`create role held_back; grant create on schema public to held_back; alter function public.removed_photo_ids(integer) owner to held_back`, [6]],
  ])("the post-check notices: %s", async (change, rows) => {
    expect(await failingAfter(after, erasurePost(), change)).toEqual(rows);
  });

  it("the pre-check is content again after the rollback", async () => {
    expect(await failingAfter(after, erasurePre(), erasureDown())).toEqual([]);
  });
});
