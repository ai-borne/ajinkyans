import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { miraBlocksRavi, notices, openOneCallWorld, people, refusal, runAs, shots } from "./one-call-fixture";

// Speed fix 2: the bell, the member's header, Settings' blocked list and the review list each read in one call.
let db: PGlite;

beforeAll(async () => {
  db = await openOneCallWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

type Context = { profile: { id: string; username: string; status: string } | null; vouching: boolean; unread: number };
const context = (as: Parameters<typeof runAs>[1], kinds: string, setup = "") =>
  runAs<Context>(db, as, `select * from public.viewer_context(${kinds})`, setup);

describe("viewer_context", () => {
  it("gives the member's own profile, the vouching flag and the unread count of the kinds asked for, in one row", async () => {
    const [row] = await context("member", `array['photo_like']`);
    expect(row).toMatchObject({ profile: { id: people.mira, username: "Mira", status: "vouched" }, vouching: true, unread: 4 });
    expect((await context("member", `array['photo_like', 'photo_tag']`))[0]?.unread).toBe(6);
    expect((await context("member", `array['photo_tag']`))[0]?.unread).toBe(2);
    expect((await context("member", `'{}'::text[]`))[0]?.unread).toBe(0);
  });

  it("counts the same notices as the bell lists, so the number and the list agree", async () => {
    const kinds = `array['photo_like', 'photo_tag']`;
    const unreadListed = await runAs<{ read_at: string | null }>(db, "member", `select read_at from public.notices_page(${kinds})`);
    expect(unreadListed.filter((row) => row.read_at === null).length).toBe((await context("member", kinds))[0]?.unread);
  });

  it("leaves out a notice from someone the member blocked, as the bell does", async () => {
    const kinds = `array['photo_like', 'photo_tag']`;
    expect((await context("member", kinds, miraBlocksRavi))[0]?.unread).toBe(4);
  });

  it("gives a profile of null to someone signed in with no profile yet, and the flag all the same", async () => {
    const [row] = await context("newcomer", `array['photo_like']`);
    expect(row).toEqual({ profile: null, vouching: true, unread: 0 });
  });

  it("reads the flag as it stands", async () => {
    const [row] = await context("member", `array['photo_like']`, `update public.app_flags set enabled = false where key = 'vouching';`);
    expect(row?.vouching).toBe(false);
  });

  it("never shows another member's notices or profile", async () => {
    expect((await context("uploader", `array['photo_like', 'photo_tag']`))[0]).toMatchObject({ profile: { id: people.ravi }, unread: 1 });
  });

  it("is refused to a visitor and the server's key, and refuses a list of kinds that is too long", async () => {
    expect(await refusal(db, "visitor", `select * from public.viewer_context()`)).toBe("42501");
    expect(await refusal(db, "server", `select * from public.viewer_context()`)).toBe("42501");
    const many = `array[${Array.from({ length: 21 }, (_, n) => `'k${n}'`).join(",")}]`;
    expect(await refusal(db, "member", `select * from public.viewer_context(${many})`)).toBe("22023");
  });
});

type Notice = {
  id: string;
  user_id: string;
  kind: string;
  photo_id: string | null;
  actor_id: string | null;
  read_at: string | null;
  actor_username: string | null;
  photo_openable: boolean | null;
};
const page = (as: Parameters<typeof runAs>[1], args: string, setup = "") =>
  runAs<Notice>(db, as, `select * from public.notices_page(${args})`, setup);

describe("notices_page", () => {
  it("lists the member's own notices of the kinds asked for, newest first, each with its actor's name and whether its photograph opens", async () => {
    const rows = await page("member", `array['photo_like', 'photo_tag']`);
    expect(rows.map((row) => row.id)).toEqual([
      notices.plain,
      notices.likeOfHeld,
      notices.likeOfRemoved,
      notices.tag,
      notices.likeNew,
      notices.likeRead,
      notices.likeOld,
    ]);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(notices.likeNew)).toMatchObject({ kind: "photo_like", actor_username: "Lata", photo_openable: true, read_at: null });
    expect(byId.get(notices.likeRead)?.read_at).not.toBeNull();
    expect(byId.get(notices.tag)).toMatchObject({ actor_username: "Ravi", photo_openable: true });
    expect(byId.get(notices.plain)).toMatchObject({ actor_username: null, photo_openable: null });
    for (const row of rows) expect(row.user_id).toBe(people.mira);
  });

  it("says a photograph does not open when it is removed or held for someone else, without hiding its notice", async () => {
    const byId = new Map((await page("member", `array['photo_like']`)).map((row) => [row.id, row]));
    expect(byId.get(notices.likeOfRemoved)?.photo_openable).toBe(false);
    expect(byId.get(notices.likeOfHeld)?.photo_openable).toBe(false);
  });

  it("asks only for the kinds named, and is capped at the limit", async () => {
    expect((await page("member", `array['photo_tag']`)).map((row) => row.id)).toEqual([notices.plain, notices.tag]);
    expect(await page("member", `array['photo_like', 'photo_tag'], 3`)).toHaveLength(3);
    for (const limit of [0, 51]) {
      expect(await refusal(db, "member", `select * from public.notices_page(array['photo_like'], ${limit})`)).toBe("22023");
    }
  });

  it("leaves out a notice from someone the member blocked", async () => {
    const rows = await page("member", `array['photo_like', 'photo_tag']`, miraBlocksRavi);
    expect(rows.map((row) => row.id)).not.toEqual(expect.arrayContaining([notices.tag]));
    expect(rows.every((row) => row.actor_id !== people.ravi)).toBe(true);
  });

  it("gives nobody else's notices, and nothing to a newcomer, a visitor or the server's key", async () => {
    expect((await page("uploader", `array['photo_like']`)).map((row) => row.user_id)).toEqual([people.ravi]);
    expect(await page("newcomer", `array['photo_like']`)).toEqual([]);
    expect(await refusal(db, "visitor", `select * from public.notices_page(array['photo_like'])`)).toBe("42501");
    expect(await refusal(db, "server", `select * from public.notices_page(array['photo_like'])`)).toBe("42501");
  });
});

type Blocked = { member_id: string; blocked_at: string; username: string | null };
const blockList = (as: Parameters<typeof runAs>[1], args = "", setup = "") =>
  runAs<Blocked>(db, as, `select member_id, blocked_at::text, username from public.blocked_members(${args})`, setup);
const raviBlocks = `insert into public.member_blocks (blocker_id, blocked_id, created_at) values
  ('${people.ravi}', '${people.mira}', '2024-09-01T00:00:00Z'), ('${people.ravi}', '${people.leaver}', '2024-09-03T00:00:00Z'),
  ('${people.ravi}', '${people.admin}', '2024-09-02T00:00:00Z'), ('${people.mira}', '${people.ravi}', '2024-09-04T00:00:00Z');`;

describe("blocked_members", () => {
  it("lists the member's own blocks, newest first, each with a name and never a school number", async () => {
    const rows = await blockList("uploader", "", raviBlocks);
    expect(rows.map((row) => [row.member_id, row.username])).toEqual([
      [people.leaver, "Lata"],
      [people.admin, "Admin"],
      [people.mira, "Mira"],
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(["blocked_at", "member_id", "username"]);
  });

  it("never shows who blocked the member", async () => {
    expect((await blockList("admin", "", raviBlocks)).map((row) => row.member_id)).toEqual([]);
    expect((await blockList("member", "", raviBlocks)).map((row) => row.member_id)).toEqual([people.ravi]);
  });

  it("pages by the last block's time and id, a page at a time, and refuses a page of 0 or over 100", async () => {
    const first = await blockList("uploader", "p_limit := 2", raviBlocks);
    expect(first.map((row) => row.member_id)).toEqual([people.leaver, people.admin]);
    const last = first[1]!;
    const next = await blockList(
      "uploader",
      `p_limit := 2, p_before_created_at := '${last.blocked_at}'::timestamptz, p_before_id := '${last.member_id}'::uuid`,
      raviBlocks,
    );
    expect(next.map((row) => row.member_id)).toEqual([people.mira]);
    for (const args of ["p_limit := 0", "p_limit := 101", "p_before_id := gen_random_uuid()"]) {
      expect({ args, code: await refusal(db, "uploader", `select * from public.blocked_members(${args})`) }).toEqual({ args, code: "22023" });
    }
  });

  it("is refused to a visitor and to the server's key", async () => {
    expect(await refusal(db, "visitor", `select * from public.blocked_members()`)).toBe("42501");
    expect(await refusal(db, "server", `select * from public.blocked_members()`)).toBe("42501");
  });
});

type Held = { id: string; updated_at: string; width: number | null; height: number | null; moderation_status: string };
describe("held_photos", () => {
  it("still lists held photographs to an admin only, now with the time their files changed and their size", async () => {
    const rows = await runAs<Held>(db, "admin", `select * from public.held_photos()`, `update public.photos set width = 900, height = 600 where id = '${shots.raviHeld}'`);
    expect(rows.map((row) => row.id)).toEqual([shots.raviHeld, shots.miraPending]);
    expect(rows.find((row) => row.id === shots.raviHeld)).toMatchObject({ width: 900, height: 600, moderation_status: "quarantined" });
    for (const row of rows) expect(new Date(row.updated_at).getTime()).toBeGreaterThan(0);
    for (const as of ["member", "uploader", "pending"] as const) {
      expect(await runAs(db, as, `select * from public.held_photos()`)).toEqual([]);
    }
    expect(await refusal(db, "visitor", `select * from public.held_photos()`)).toBe("42501");
  });
});
