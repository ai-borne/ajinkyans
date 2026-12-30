import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KEPT_PHOTOS_QUESTION, READING_PACE } from "./constants";
import { SLOW_DOWN_CODE } from "./database-refusals";
import { at, notShownSql, openKeptWorld, QUESTION } from "./kept-photos-fixture";
import { callers, codeOf, people, photoNo, runAs, story, uploadSql, type Caller } from "./posts-fixture";

let db: PGlite;
beforeAll(async () => {
  db = await openKeptWorld("migrated");
}, 180_000);
afterAll(() => db?.close());

const [CLEAR, HELD, REMOVED, OWN, NEVER] = [61, 62, 63, 64, 99].map(photoNo) as [string, string, string, string, string];
const add = (id: string, by: string, status: string) => uploadSql(id, by, null).replace("'pending'", `'${status}'`) + ";";
const photographs = `${add(CLEAR, people.ravi, "clear")}${add(HELD, people.ravi, "pending")}${add(REMOVED, people.ravi, "clear")}${add(OWN, people.mira, "clear")}
  update public.photos set deleted_at = now(), deleted_by = '${people.ravi}' where id = '${REMOVED}';`;
const ALL = [CLEAR, HELD, REMOVED, OWN, NEVER];
const asked = async (as: Caller, ids: readonly string[], setup = "") => (await runAs<{ id: string }>(db, as, notShownSql(ids), photographs + QUESTION + setup)).map(({ id }) => id);

describe("which photographs a member may not see", () => {
  it("names one that was removed, is held, or never was, all alike, and none that the member may see", async () => {
    expect(await asked("member", ALL)).toEqual([HELD, REMOVED, NEVER].sort());
    expect(await asked("member", [CLEAR])).toEqual([]);
    expect(await asked("member", [])).toEqual([]);
  });

  it("is the very rule that the photographs themselves are read by, for each kind of member", async () => {
    for (const as of ["uploader", "member", "admin"] as const) {
      const seen = (await runAs<{ id: string }>(db, as, `select id from public.photos where id in (${ALL.map((id) => `'${id}'`).join(",")})`, photographs)).map(({ id }) => id);
      expect(await asked(as, ALL), as).toEqual(ALL.filter((id) => !seen.includes(id)).sort());
    }
  });

  it("names those of somebody the member has blocked", async () => {
    const block = `insert into public.member_blocks (blocker_id, blocked_id) values ('${callers.member}', '${people.ravi}');`;
    expect(await asked("member", [CLEAR, OWN], block)).toEqual([CLEAR]);
  });

  it("takes a limited number at a time, and each photograph once", async () => {
    const many = (count: number) => `select count(*)::int as n from public.photos_not_shown((select array_agg(gen_random_uuid()) from generate_series(1, ${count})))`;
    expect(await runAs(db, "member", many(KEPT_PHOTOS_QUESTION.ids), QUESTION)).toEqual([{ n: KEPT_PHOTOS_QUESTION.ids }]);
    expect(await codeOf(runAs(db, "member", many(KEPT_PHOTOS_QUESTION.ids + 1), QUESTION))).toBe("22023");
    expect(await asked("member", [NEVER, NEVER])).toEqual([NEVER]);
  });

  it("gives no list at all to a visitor, the server, or somebody who may not see the photographs: an empty phone must not come of it", async () => {
    for (const as of ["visitor", "server", "newcomer", "pending"] as const) {
      expect(await codeOf(runAs(db, as, notShownSql([CLEAR]), "update public.app_flags set enabled = true;" + QUESTION)), as).toBe("42501");
    }
  });
});

describe("the pace of these questions", () => {
  const paced = (pages: number) => `insert into public.reading_pace (member_id, hour, pages) values ('${callers.member}', date_trunc('hour', now()), ${pages});`;
  const pagesAfter = async (setup: string, reads: readonly string[]) => {
    let pages: unknown;
    await story(db, async () => {
      await db.exec(setup);
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [callers.member]);
      await db.exec("set local role authenticated");
      for (const read of reads) await db.query(read);
      await db.exec("reset role");
      pages = (await db.query<{ pages: number }>(`select pages from public.reading_pace where member_id = '${callers.member}'`)).rows[0]?.pages;
    });
    return pages;
  };

  it("is counted with the pages of the lists, one for each question", async () => {
    expect(await pagesAfter(QUESTION, [notShownSql([CLEAR])])).toBe(1);
    expect(await pagesAfter(QUESTION + paced(41), [notShownSql([CLEAR])])).toBe(42);
  });

  it("stops well before the lists do, so a member can go on reading", async () => {
    const { pages } = KEPT_PHOTOS_QUESTION;
    expect(await pagesAfter(QUESTION + paced(pages - 1), [notShownSql([CLEAR])])).toBe(pages);
    expect(await codeOf(pagesAfter(QUESTION + paced(pages), [notShownSql([CLEAR])]))).toBe(SLOW_DOWN_CODE);
    expect(await pagesAfter(at("/rpc/feed_posts") + paced(pages), ["select * from public.feed_posts()"])).toBe(pages + 1);
    expect(pages).toBeLessThan(READING_PACE.alert);
    expect(await codeOf(pagesAfter(at("/rpc/feed_posts") + paced(READING_PACE.limit), ["select * from public.feed_posts()"]))).toBe(SLOW_DOWN_CODE);
  });

  it("opens no other member's row to a question of this kind", async () => {
    const rows = await runAs(db, "member", "select id from public.profiles", at("/profiles"));
    expect(rows).toEqual([{ id: callers.member }]);
  });
});
