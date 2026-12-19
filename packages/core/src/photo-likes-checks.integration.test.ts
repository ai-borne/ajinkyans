import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { like, likesPost, likesPre, openLikesWorld, people, photoLikesUp, shots } from "./photo-likes-fixture";

// The read-only queries Sunil runs in the SQL editor before and after the likes migration. They are tested like code:
// they only read, every "ok" row is true in the state it is written for and false where it should warn, and KEEP agrees.
type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const keep = (rows: Row[]) => rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);
const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;

async function run(db: PGlite, sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

let before: PGlite;
let after: PGlite;
let odd: PGlite;

beforeAll(async () => {
  [before, after, odd] = await Promise.all([1, 2, 3].map(() => openLikesWorld({ migrated: false })));
  await after.exec(photoLikesUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, odd].map((db) => db?.close()));
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phase 5 applied)", async () => {
    const rows = await run(before, likesPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(5);
    expect(failing(rows)).toEqual([]);
    expect(likesPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the photograph and notice counts", async () => {
    expect(keep(await run(before, likesPre())).join("\n")).toMatch(/photos=5 not_removed=4[\s\S]*notifications=1 photo_tag=1/);
  });

  it("warns once the migration is applied: the table, the functions and the notice rule are already there", async () => {
    expect(failing(await run(after, likesPre()))).toEqual([2, 3, 4, 5]);
  });

  it("warns when the Feed migration of Phase 5 is not the one written", async () => {
    await odd.exec(`drop function public.feed_photos(integer, integer, public.photo_house, public.occasion, text, timestamptz, uuid, integer)`);
    expect(failing(await run(odd, likesPre()))).toEqual([1]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the migration is applied", async () => {
    const rows = await run(after, likesPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(8);
    expect(failing(rows)).toEqual([]);
    expect(likesPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the migration, because nothing it checks is there", async () => {
    expect(failing(await run(before, likesPost()))).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7]));
  });

  it("says not ok once a like has been written, because photo_likes must start empty", async () => {
    const used = await openLikesWorld({ migrated: true });
    try {
      await like(used, people.member, shots.clear);
      expect(failing(await run(used, likesPost()))).toEqual([8]);
    } finally {
      await used.close();
    }
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, likesPost()))).toEqual(keep(await run(before, likesPre())));
  });
});
