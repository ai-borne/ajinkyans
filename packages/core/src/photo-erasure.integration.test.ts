import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { ERASE_PHOTOS_PER_CALL, REMOVED_PHOTO_DAYS, TAKEN_DOWN_PHOTO_DAYS } from "./constants";
import { actAs, burst, callers, codeOf, crowd, people, runAs, story, type Caller } from "./posts-fixture";
import { dueAfter, dueSql, erasureDown, erasureUp, noneRemoved, noteSql, openErasureWorld, removedAgo } from "./photo-erasure-fixture";
import { tableRightsSql } from "./table-rights";

// Removing a photograph only hides it. Its files have to leave storage as well, but not at once: a mistake can be put right for a
// week, and what an admin took down is kept, unseen, for as long as the law may ask for it.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
const [first, second, third] = burst as [string, string, string];
const ADMIN = `'${callers.admin}'` as const;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openErasureWorld({ migrated: false })));
  for (const db of [after, undone]) {
    await db.exec(erasureUp());
    await db.exec(erasureUp());
  }
  await undone.exec(erasureDown());
  await undone.exec(erasureDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("which removed photographs are due", () => {
  it("a member's own is due a week after they removed it, and not a minute before", async () => {
    expect(await dueAfter(after, noneRemoved + removedAgo(first, REMOVED_PHOTO_DAYS, "uploader_id", 1))).toEqual([first]);
    expect(await dueAfter(after, noneRemoved + removedAgo(first, REMOVED_PHOTO_DAYS, "uploader_id", -1))).toEqual([]);
  });

  it("one an admin took down is due only after 180 days, and so is one whose admin has left since", async () => {
    for (const by of [ADMIN, "null"] as const) {
      expect(await dueAfter(after, noneRemoved + removedAgo(first, TAKEN_DOWN_PHOTO_DAYS, by, -1))).toEqual([]);
      expect(await dueAfter(after, noneRemoved + removedAgo(first, TAKEN_DOWN_PHOTO_DAYS, by, 1))).toEqual([first]);
    }
    expect(TAKEN_DOWN_PHOTO_DAYS).toBeGreaterThanOrEqual(180);
  });

  it("one that was never removed is never due, however old", async () => {
    expect(await dueAfter(after, noneRemoved + "update public.photos set created_at = now() - interval '9 years';")).toEqual([]);
  });

  it("the longest removed come first, a round at a time, and no more than the most one call gives", async () => {
    const setup = noneRemoved + removedAgo(first, 9, "uploader_id") + removedAgo(second, 30, "uploader_id") + removedAgo(third, 20, "uploader_id");
    expect(await dueAfter(after, setup)).toEqual([second, third, first]);
    expect(await dueAfter(after, setup, 2)).toEqual([second, third]);
    for (const nothing of [0, -1, null]) expect(await dueAfter(after, setup, nothing)).toEqual([]);
    expect(erasureUp()).toContain(`limit least(greatest(coalesce(p_limit, 0), 0), ${ERASE_PHOTOS_PER_CALL});`);
  });

  it("follows what the app itself does when a member removes their post", async () => {
    await story(after, async () => {
      await after.exec(noneRemoved);
      const { rows } = await after.query<{ post_id: string }>("select post_id from public.photos where id = $1", [first]);
      const inPost = (await after.query<{ id: string }>("select id from public.photos where post_id = $1", [rows[0]!.post_id])).rows.map(({ id }) => id);
      const own = (Object.keys(callers) as Caller[]).find((as) => callers[as] === people.ravi)!;
      await actAs(after, own, `select public.remove_post('${rows[0]!.post_id}')`);
      expect((await after.query(dueSql())).rows).toEqual([]);
      await after.exec(`update public.photos set deleted_at = deleted_at - interval '${REMOVED_PHOTO_DAYS} days 1 minute' where deleted_at is not null`);
      expect((await after.query<{ id: string }>(dueSql())).rows.map(({ id }) => id).sort()).toEqual(inPost.sort());
    });
  });
});

describe("noting that the files are gone", () => {
  const setup = noneRemoved + removedAgo(first, 9, "uploader_id") + removedAgo(second, 8, "uploader_id");

  it("takes them off the list, and saying it twice is harmless", async () => {
    expect(await dueAfter(after, `${setup} ${noteSql(first)}; ${noteSql(first)};`)).toEqual([second]);
  });

  it("notes nothing for a photograph that is not removed, or that is not there", async () => {
    await story(after, async () => {
      await after.exec(noneRemoved);
      await after.query(noteSql(crowd[0]!, "00000000-0000-4000-8000-00000000dead"));
      expect((await after.query("select * from public.erased_photos")).rows).toEqual([]);
    });
  });

  it("leaves the photograph's row as it was, and goes with it when the account is deleted", async () => {
    await story(after, async () => {
      await after.exec(setup);
      const row = () => after.query("select * from public.photos where id = $1", [first]).then(({ rows }) => rows);
      const was = await row();
      await after.query(noteSql(first));
      expect(await row()).toEqual(was);
      await after.exec(`delete from public.photos where id = '${first}'`);
      expect((await after.query("select * from public.erased_photos")).rows).toEqual([]);
    });
  });
});

describe("who may ask", () => {
  it.each(["visitor", "member", "uploader", "admin"] as Caller[])("not a %s: neither function, nor the table", async (as) => {
    for (const sql of [dueSql(), noteSql(first), "select * from public.erased_photos"]) expect(await codeOf(runAs(after, as, sql))).toBe("42501");
  });

  it("the server may call both and read the table with neither", async () => {
    expect(await codeOf(runAs(after, "server", dueSql()))).toBe("ran");
    expect(await codeOf(runAs(after, "server", noteSql(first)))).toBe("ran");
    expect(await codeOf(runAs(after, "server", "select * from public.erased_photos"))).toBe("42501");
    expect((await after.query<{ rights: string }>(tableRightsSql("public.erased_photos"))).rows[0]!.rights).toBe(" | ");
  });
});

describe("the migration", () => {
  it("has an index for the list, so a round never reads every photograph", async () => {
    const { rows } = await after.query<{ def: string }>("select pg_get_indexdef('public.photos_removed_at_idx'::regclass) as def");
    expect(rows[0]!.def).toMatch(/\(deleted_at\) WHERE \(deleted_at IS NOT NULL\)/);
  });

  it("is safe to run twice, and its rollback leaves the database as it was", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });
});
