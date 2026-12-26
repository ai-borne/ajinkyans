import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { AUDIT_NOW, expectedRights } from "./base-table-rights";
import { MAX_TAGS_PER_PHOTO } from "./constants";
import { numbers, shot, tagsOf, tagSql } from "./photo-tag-limit-fixture";
import { actAs, callers, people, refusal, story, type Caller } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { openTagIdWorld, tagIdDown, tagIdPost, tagIdPre, tagIdUp, tagRights } from "./tag-id-readable-fixture";

// Adding school numbers to a posted photograph asks for the numbers that were saved, and the API then hands back the tag's id too
// (written-rows.integration.test.ts). Members could not read that id, so the database refused every such save.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
let kept: string[];

const taggers: Caller[] = ["member", "uploader", "admin", "formerCaptain"];
const [THERE, NEW] = [numbers(1)[0]!, "5000"];
/** What the API runs for the tag route: `.upsert(…, { ignoreDuplicates: true }).select("school_number")`. */
const asTheApi = (as: Caller, photo: string, tags: string[], by = callers[as]) =>
  tagSql(photo, by, tags, "on conflict (photo_id, school_number) do nothing returning id, school_number");

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openTagIdWorld({ migrated: false })));
  kept = keep(await runChecks(after, tagIdPre()));
  for (const db of [after, undone]) {
    await db.exec(tagIdUp());
    await db.exec(tagIdUp());
  }
  await undone.exec(tagIdDown());
  await undone.exec(tagIdDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("adding numbers to a posted photograph, as the API asks for it", () => {
  it.each(taggers)("was refused to a %s", async (as) => {
    expect(await refusal(before, as, asTheApi(as, shot.nearlyFull, [NEW]))).toBe("42501");
  });

  it.each(taggers)("saves a %s's new number beside one already there, and hands back only the new one", async (as) => {
    await story(after, async () => {
      const saved = await actAs<{ id: string; school_number: string }>(after, as, asTheApi(as, shot.nearlyFull, [THERE, NEW]));
      expect(saved.map(({ school_number }) => school_number)).toEqual([NEW]);
      expect(await tagsOf(after, shot.nearlyFull)).toBe(MAX_TAGS_PER_PHOTO);
    });
  });

  it("is still refused to a visitor, a pending member, the server, and one member writing as another", async () => {
    for (const as of ["visitor", "pending"] as const) expect(await refusal(after, as, asTheApi(as, shot.empty, [NEW], people.pending))).toBe("42501");
    expect(await refusal(after, "server", asTheApi("member", shot.empty, [NEW]))).toBe("42501");
    expect(await refusal(after, "member", asTheApi("member", shot.empty, [NEW], callers.uploader))).toBe("42501");
  });
});

describe("what else a member may read of a tag", () => {
  it("is not who added it, or when", async () => {
    for (const column of ["created_by", "created_at", "*"]) expect(await refusal(after, "member", `select ${column} from public.photo_tags`)).toBe("42501");
  });

  it("is nothing for a visitor or the server, and no rows for a pending member", async () => {
    for (const as of ["visitor", "server"] as const) expect(await refusal(after, as, `select id from public.photo_tags`)).toBe("42501");
    await story(after, async () => {
      expect(await actAs(after, "pending", `select id from public.photo_tags`)).toEqual([]);
      expect((await actAs(after, "member", `select id from public.photo_tags`)).length).toBeGreaterThan(MAX_TAGS_PER_PHOTO);
    });
  });
});

describe("the migration, run twice", () => {
  it("adds that one right and nothing else", async () => {
    expect(await tagRights(after)).toBe(expectedRights("photo_tags", AUDIT_NOW));
    expect(await tagRights(before)).toBe(expectedRights("photo_tags"));
    expect((await tagRights(after)).replace("id authenticated=r ", "")).toBe(await tagRights(before));
  });
});

describe("the checks around it", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [tagIdPre(), tagIdPost()]) onlyReads(sql);
    const [pre, post] = [await runChecks(before, tagIdPre()), await runChecks(after, tagIdPost())];
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([2, 2]);
    expect(kept).toHaveLength(3);
    expect(keep(post)).toEqual(kept);
  });

  it("say so when it is applied already, not applied yet, or another right is there", async () => {
    expect(failing(await runChecks(after, tagIdPre()))).toEqual([1, 2]);
    expect(failing(await runChecks(before, tagIdPost()))).toEqual([1, 2]);
    await story(after, async () => {
      await after.exec(`grant select (created_by) on public.photo_tags to authenticated`);
      const { rows } = await after.query<{ n: number; ok: boolean | null }>(tagIdPost());
      expect(rows.filter(({ ok }) => ok === false).map(({ n }) => n)).toEqual([2]);
    });
  });
});

describe("the rollback, run twice", () => {
  it("puts every right, function and trigger back as it was", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(failing(await runChecks(undone, tagIdPre()))).toEqual([]);
  });
});
