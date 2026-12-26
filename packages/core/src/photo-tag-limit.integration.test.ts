import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO } from "./constants";
import { numbers, openTagLimitWorld, OVER, shot, tagLimitDown, tagLimitPost, tagLimitPre, tagLimitUp, tagsOf, tagSql } from "./photo-tag-limit-fixture";
import { actAs, callers, codeOf, people, refusal, story, type Caller } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The app counts a photograph's tags before it adds more, so two requests at once, or one sent straight to the database, could
// pass the limit. Now the database counts too. Each member kind is asked, because the limit must not open or close a door.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let kept: string[];
const allTags = async (db: PGlite) => (await db.query(`select photo_id, school_number, created_by from public.photo_tags order by photo_id, school_number`)).rows;
let tagsBefore: unknown[];

const taggers: Caller[] = ["member", "uploader", "admin", "formerCaptain"];
const NEW = numbers(2, 5000);
const add = (as: Caller, photo: string, tags: string[], rest = "") => tagSql(photo, callers[as], tags, rest);

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openTagLimitWorld({ migrated: false })));
  tagsBefore = await allTags(after);
  kept = keep(await runChecks(after, tagLimitPre()));
  for (const db of [after, undone]) {
    await db.exec(tagLimitUp());
    await db.exec(tagLimitUp());
  }
  await undone.exec(tagLimitDown());
  await undone.exec(tagLimitDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("a photograph's tags, before this migration", () => {
  it("could pass the limit in the database, which is why it is needed", async () => {
    expect(await refusal(before, "member", add("member", shot.full, [NEW[0]!]))).toBe("ran");
  });
});

describe("a photograph's tags, with the limit in the database", () => {
  it.each(taggers)("lets a %s add the last tag there is room for, and not one more", async (as) => {
    expect(await refusal(after, as, add(as, shot.nearlyFull, [NEW[0]!]))).toBe("ran");
    expect(await refusal(after, as, add(as, shot.nearlyFull, NEW))).toBe(DB_ERROR_CODES.tagsFull);
    expect(await refusal(after, as, add(as, shot.full, [NEW[0]!]))).toBe(DB_ERROR_CODES.tagsFull);
  });

  it("takes a new photograph's tags up to the limit in one go, and refuses all of them over it", async () => {
    expect(await refusal(after, "member", add("member", shot.empty, numbers(MAX_TAGS_PER_PHOTO)))).toBe("ran");
    await story(after, async () => {
      await after.exec("savepoint asked");
      expect(await codeOf(actAs(after, "member", add("member", shot.empty, numbers(MAX_TAGS_PER_PHOTO + 1))))).toBe(DB_ERROR_CODES.tagsFull);
      await after.exec("rollback to savepoint asked");
      expect(await tagsOf(after, shot.empty)).toBe(0);
    });
  });

  it("counts each photograph by itself, and refuses the request when any of them would pass the limit", async () => {
    const both = (first: string, second: string) =>
      `insert into public.photo_tags (photo_id, school_number, created_by) values ('${first}', '5000', '${callers.member}'), ('${second}', '5000', '${callers.member}')`;
    expect(await refusal(after, "member", both(shot.empty, shot.nearlyFull))).toBe("ran");
    expect(await refusal(after, "member", both(shot.empty, shot.full))).toBe(DB_ERROR_CODES.tagsFull);
  });

  it("leaves a photograph already over it with every tag, and adds none", async () => {
    expect(await tagsOf(after, shot.over)).toBe(OVER);
    expect(await refusal(after, "member", add("member", shot.over, [NEW[0]!]))).toBe(DB_ERROR_CODES.tagsFull);
  });

  // The app saves tags this way (apps/web/app/api/v1/photos/[id]/tags): a number already there is passed over, not refused.
  const skippingThere = "on conflict (photo_id, school_number) do nothing";

  it.each(taggers)("lets a %s add the new numbers beside one already there, up to the limit and no further", async (as) => {
    const there = numbers(1)[0]!;
    await story(after, async () => {
      // It hands back only what it added: the app tells the member from this which numbers were saved and which skipped.
      const saved = await actAs(after, as, add(as, shot.nearlyFull, [there, NEW[0]!], `${skippingThere} returning school_number`));
      expect(saved).toEqual([{ school_number: NEW[0] }]);
      expect(await tagsOf(after, shot.nearlyFull)).toBe(MAX_TAGS_PER_PHOTO);
    });
    expect(await refusal(after, as, add(as, shot.nearlyFull, [there, ...NEW], skippingThere))).toBe(DB_ERROR_CODES.tagsFull);
    for (const photo of [shot.full, shot.over]) expect(await refusal(after, as, add(as, photo, [there], skippingThere))).toBe("ran");
  });

  it("still answers that a tag is already there, on a full photograph and one over the limit", async () => {
    for (const photo of [shot.full, shot.over]) {
      const again = numbers(1);
      expect(await refusal(after, "member", add("member", photo, again))).toBe(DB_ERROR_CODES.duplicate);
      expect(await refusal(after, "member", add("member", photo, again, "on conflict do nothing"))).toBe("ran");
    }
  });

  it("refuses a visitor, a pending member and one member writing as another, as before", async () => {
    for (const db of [before, after]) {
      for (const as of ["visitor", "pending"] as const) expect(await refusal(db, as, tagSql(shot.empty, people.pending, NEW))).toBe("42501");
      expect(await refusal(db, "member", tagSql(shot.empty, callers.uploader, NEW))).toBe("42501");
      expect(await refusal(db, "server", tagSql(shot.empty, callers.member, NEW))).toBe("42501");
    }
  });

  it("lets nobody move a tag to another photograph, so adding is the only way in", async () => {
    for (const as of ["visitor", "member", "admin", "server"] as const) {
      expect(await refusal(after, as, `update public.photo_tags set photo_id = '${shot.full}'`)).toBe("42501");
    }
  });
});

// One connection cannot race itself. What makes two safe is that each holds the photograph's lock until it commits, and counts only
// once it has it. (A race on a real Postgres with two connections is in the pull request.)
describe("two requests at once", () => {
  const locks = async () => (await after.query<{ objid: number }>(`select objid from pg_locks where locktype = 'advisory' and granted order by 1`)).rows.length;

  it("wait for each other on the same photograph: the lock outlasts the request, until it is saved", async () => {
    await story(after, async () => {
      expect(await locks()).toBe(0);
      await actAs(after, "member", add("member", shot.empty, [NEW[0]!]));
      expect(await locks()).toBe(1);
      await actAs(after, "uploader", add("uploader", shot.empty, [NEW[1]!]));
      expect(await locks()).toBe(1);
      await actAs(after, "member", add("member", shot.nearlyFull, [NEW[0]!]));
      expect(await locks()).toBe(2);
    });
    expect(await locks()).toBe(0);
  });

  it("count only once they have the lock", () => {
    const body = tagLimitUp().replace(/--.*$/gm, "");
    expect(body.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(0);
    expect(body.indexOf("count(*)")).toBeGreaterThan(body.indexOf("pg_advisory_xact_lock"));
  });
});

describe("the migration", () => {
  it("repeats the app's own number and code", () => {
    expect(tagLimitUp()).toContain(`> ${MAX_TAGS_PER_PHOTO} then`);
    expect(tagLimitUp()).toContain(`errcode = '${DB_ERROR_CODES.tagsFull}'`);
  });

  it("changes no tag, even run twice", async () => {
    expect(tagsBefore.length).toBeGreaterThan(MAX_TAGS_PER_PHOTO * 3);
    expect(await allTags(after)).toEqual(tagsBefore);
  });
});

describe("the checks around it", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [tagLimitPre(), tagLimitPost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, tagLimitPre()), await runChecks(after, tagLimitPost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([4, 5]);
    expect(kept).toHaveLength(3);
    expect(keep(post)).toEqual(kept);
    expect(kept[0]).toMatch(/photographs=1 most tags on one=23$/);
  });

  it("the pre-check says so once the migration is applied, or when a tag could be changed", async () => {
    expect(failing(await runChecks(after, tagLimitPre()))).toEqual([1, 2]);
    await expectFailing(before, tagLimitPre(), `grant update (photo_id) on public.photo_tags to authenticated`, [3]);
  });

  it("the post-check says so when it has not been applied, or is not whole", async () => {
    expect(failing(await runChecks(before, tagLimitPost()))).toEqual([1, 2, 3, 4]);
    const changes: [string, number[]][] = [
      [`alter table public.photo_tags disable trigger photo_tags_limit`, [1]],
      [`alter function public.enforce_photo_tag_limit() security invoker`, [2]],
      [`alter function public.enforce_photo_tag_limit() set search_path = public`, [2]],
      [`grant execute on function public.enforce_photo_tag_limit() to authenticated`, [3]],
      [`create role held_back; grant create on schema public to held_back; alter function public.enforce_photo_tag_limit() owner to held_back`, [4]],
      [`drop trigger photo_tags_notify on public.photo_tags`, [5]],
    ];
    for (const [change, rows] of changes) await expectFailing(after, tagLimitPost(), change, rows);
  });

  async function expectFailing(db: PGlite, check: string, change: string, expected: number[]) {
    await story(db, async () => {
      await db.exec(change);
      const { rows } = await db.query<{ n: number; ok: boolean | null }>(check);
      expect({ change, failing: rows.filter(({ ok }) => ok === false).map(({ n }) => n) }).toEqual({ change, failing: expected });
    });
  }
});

describe("the rollback, even run twice", () => {
  it("puts everything back as it was, tags included, and a photograph may pass the limit again", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(await allTags(undone)).toEqual(await allTags(before));
    expect(await refusal(undone, "member", add("member", shot.full, [NEW[0]!]))).toBe("ran");
    expect(failing(await runChecks(undone, tagLimitPre()))).toEqual([]);
  });
});
