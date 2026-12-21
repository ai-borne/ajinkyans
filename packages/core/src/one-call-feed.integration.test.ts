import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { feedIds, feedRows, miraBlocksRavi, openOneCallWorld, people, raviBlocksMira, refusal, runAs, shots, type FeedRow } from "./one-call-fixture";

// Speed fix 2: feed_photos gives a page of photograph cards with everything a card needs in one call: when the files last
// changed, their size, whether the photograph is held, and its likes. It also lists one member's photographs, or one
// photograph, under the same visibility rule, which is how Me and a photograph's own page ask for theirs.
let db: PGlite;

beforeAll(async () => {
  db = await openOneCallWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

// Newest posted first, as Mira sees them: her own pending photograph shows, Ravi's held and removed ones do not.
const miraSees = [shots.noYear, shots.miraPending, shots.miraIn2004, shots.raviNew, shots.miraIn1998, shots.raviOld];

describe("a card carries its own facts", () => {
  it("gives each card the time its files changed, its size, its status and its likes, newest posted first", async () => {
    const rows = await feedRows<FeedRow>(db, "member");
    expect(rows.map((row) => row.id)).toEqual(miraSees);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(shots.raviNew)).toMatchObject({ width: 4000, height: 3000, moderation_status: "clear", like_count: 1, liked_by_me: true });
    expect(byId.get(shots.miraIn2004)).toMatchObject({ width: 1200, height: 1800, like_count: 1, liked_by_me: false });
    expect(byId.get(shots.raviOld)).toMatchObject({ width: null, height: null, like_count: 1, liked_by_me: false });
    expect(byId.get(shots.noYear)).toMatchObject({ like_count: 0, liked_by_me: false });
    expect(byId.get(shots.miraPending)?.moderation_status).toBe("pending");
    for (const row of rows) expect(new Date(row.updated_at).getTime()).toBeGreaterThan(0);
  });

  it("counts likes exactly as photo_like_summary does, for every member, so there is one rule", async () => {
    for (const as of ["member", "uploader", "admin", "formerCaptain"] as const) {
      const rows = await feedRows<FeedRow>(db, as);
      const ids = `array[${rows.map((row) => `'${row.id}'::uuid`).join(",")}]`;
      const summary = await runAs<{ photo_id: string; like_count: number; liked_by_me: boolean }>(
        db,
        as,
        `select * from public.photo_like_summary(${ids})`,
      );
      expect({ as, likes: rows.map((row) => [row.id, row.like_count, row.liked_by_me]).sort() }).toEqual({
        as,
        likes: summary.map((row) => [row.photo_id, row.like_count, row.liked_by_me]).sort(),
      });
    }
  });

  it("keeps the names of the members tagged", async () => {
    const rows = await feedRows<FeedRow>(db, "member");
    expect(rows.find((row) => row.id === shots.raviNew)?.tagged_usernames).toEqual(["Mira"]);
    expect(rows.find((row) => row.id === shots.noYear)?.tagged_usernames).toEqual([]);
  });
});

describe("who may see which photograph", () => {
  it("shows a held photograph only to its uploader and the admins, and never a removed one", async () => {
    expect(await feedIds(db, "uploader")).toContain(shots.raviHeld);
    expect(await feedIds(db, "admin")).toContain(shots.raviHeld);
    for (const as of ["member", "formerCaptain"] as const) expect(await feedIds(db, as)).not.toContain(shots.raviHeld);
    for (const as of ["member", "uploader", "admin"] as const) expect(await feedIds(db, as)).not.toContain(shots.raviRemoved);
  });

  it("gives nothing to a member still waiting, and refuses a visitor and the server's key", async () => {
    expect(await feedIds(db, "pending")).toEqual([]);
    expect(await feedIds(db, "newcomer")).toEqual([]);
    expect(await refusal(db, "visitor", `select * from public.feed_photos()`)).toBe("42501");
    expect(await refusal(db, "server", `select * from public.feed_photos()`)).toBe("42501");
  });

  it("hides a blocked member's photographs, and their likes do not show on a page that is no longer visible", async () => {
    expect(await feedIds(db, "uploader", "", raviBlocksMira)).toEqual(
      (await feedIds(db, "uploader")).filter((id) => ![shots.miraIn2004, shots.miraIn1998, shots.miraPending].includes(id as never)),
    );
    expect(await feedIds(db, "member", "", miraBlocksRavi)).toEqual([shots.noYear, shots.miraPending, shots.miraIn2004, shots.miraIn1998]);
  });

  it("still answers the old call with its eight named arguments, as the app running today sends it", async () => {
    const rows = await runAs<{ id: string }>(
      db,
      "member",
      `select id from public.feed_photos(p_batch := null, p_decade := null, p_house := null, p_occasion := null,
         p_school_number := null, p_cursor_created_at := null, p_cursor_id := null, p_limit := 24)`,
    );
    expect(rows.map((row) => row.id)).toEqual(miraSees);
  });
});

describe("one member's photographs", () => {
  it("lists only that member's, newest first, held ones included for the member and the admin", async () => {
    const mine = `p_uploader := '${people.ravi}'`;
    expect(await feedIds(db, "uploader", mine)).toEqual([shots.raviNew, shots.raviHeld, shots.raviOld]);
    expect(await feedIds(db, "admin", mine)).toEqual([shots.raviNew, shots.raviHeld, shots.raviOld]);
    expect(await feedIds(db, "member", mine)).toEqual([shots.raviNew, shots.raviOld]);
  });

  it("walks a member's photographs with the cursor, each exactly once", async () => {
    const walked: string[] = [];
    let cursor: { created_at: string; id: string } | null = null;
    for (let guard = 0; guard < 6; guard += 1) {
      const page: { id: string; created_at: string }[] = await runAs(
        db,
        "uploader",
        `select id, created_at::text from public.feed_photos(p_uploader := '${people.ravi}', p_limit := 2,
           p_cursor_created_at := ${cursor ? `'${cursor.created_at}'::timestamptz` : "null"}, p_cursor_id := ${cursor ? `'${cursor.id}'::uuid` : "null"})`,
      );
      if (page.length === 0) break;
      walked.push(...page.map((row) => row.id));
      const last = page[page.length - 1];
      cursor = last ? { created_at: last.created_at, id: last.id } : null;
    }
    expect(walked).toEqual([shots.raviNew, shots.raviHeld, shots.raviOld]);
  });

  it("gives nothing for a member who posted nothing", async () => {
    expect(await feedIds(db, "member", `p_uploader := '${people.leaver}'`)).toEqual([]);
  });
});

describe("one photograph", () => {
  const one = (id: string) => `p_photo_id := '${id}', p_limit := 1`;

  it("gives that photograph's card, with its uploader's name and its tagged names", async () => {
    const [row] = await feedRows<FeedRow>(db, "member", one(shots.raviNew));
    expect(row).toMatchObject({ id: shots.raviNew, uploader_username: "Ravi", tagged_usernames: ["Mira"], like_count: 1, liked_by_me: true });
  });

  it("gives nothing for a photograph the member may not see, or one that does not exist", async () => {
    expect(await feedIds(db, "member", one(shots.raviHeld))).toEqual([]);
    expect(await feedIds(db, "member", one(shots.raviRemoved))).toEqual([]);
    expect(await feedIds(db, "member", one("00000000-0000-4000-8000-00000000ffff"))).toEqual([]);
    expect(await feedIds(db, "uploader", one(shots.raviHeld))).toEqual([shots.raviHeld]);
    expect(await feedIds(db, "uploader", one(shots.raviNew), raviBlocksMira)).toEqual([shots.raviNew]);
    expect(await feedIds(db, "uploader", one(shots.miraIn2004), raviBlocksMira)).toEqual([]);
  });
});

describe("the page limit", () => {
  it("still refuses a page of 0 or over 48, and half a cursor", async () => {
    for (const args of ["p_limit := 0", "p_limit := 49", "p_cursor_id := gen_random_uuid()", "p_cursor_created_at := now()"]) {
      expect({ args, code: await refusal(db, "member", `select * from public.feed_photos(${args})`) }).toEqual({ args, code: "22023" });
    }
  });
});
