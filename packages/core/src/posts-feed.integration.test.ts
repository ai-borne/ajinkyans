import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_PHOTOS_PER_POST, PHOTO_PAGE_MAX, PHOTO_PAGE_SIZE, POST_FIRST_PHOTOS } from "./constants";
import {
  apart, burst, crowd, familyHash, feedPosts, openPostsWorld, people, postOf, refusal, runAs, sharedPosts, shots, type Caller, type SentPost,
} from "./posts-fixture";

// How a page of posts is read: the member's own call (feed_posts) and a batch family link's (shared_posts).
let db: PGlite;
beforeAll(async () => {
  db = await openPostsWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const readers = ["member", "uploader", "admin", "formerCaptain"] as const satisfies readonly Caller[];
const photosOf = (posts: readonly SentPost[]) => posts.flatMap((post) => post.photos.map(({ id }) => id));
const whole = async (as: Caller, setup = "") => {
  const posts = await feedPosts(db, as, "", setup);
  return Promise.all(posts.map(async ({ id }) => (await feedPosts(db, as, `p_post_id := '${id}'`, setup))[0]!));
};
const holding = (posts: readonly SentPost[], photo: string) => posts.find((post) => post.photos.some(({ id }) => id === photo));

describe("a page of posts", () => {
  it("lists every photograph each member may see exactly once, and no other, newest post first", async () => {
    for (const as of readers) {
      const visible = (await runAs<{ id: string }>(db, as, `select id from public.photos`)).map(({ id }) => id);
      const posts = await whole(as);
      expect({ as, photos: photosOf(posts).sort() }).toEqual({ as, photos: visible.sort() });
      const times = posts.map((post) => new Date(post.created_at).getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));
    }
  });

  it("brings each post's first photographs in their order, the number of all of them, and the caption once", async () => {
    const post = holding(await feedPosts(db, "member"), burst[0]!)!;
    expect(post).toMatchObject({ uploader_id: people.ravi, uploader_username: "Ravi", caption: "Sports day", batch_year: 1998, photo_count: 5, held: false });
    expect(post.photos.map(({ id }) => id)).toEqual(burst.slice(0, POST_FIRST_PHOTOS));
    for (const photo of post.photos) expect(photo).not.toHaveProperty("caption");
  });

  it("gives one post with all its photographs, up to as many as a post may hold", async () => {
    const [post] = await feedPosts(db, "member", `p_post_id := '${await postOf(db, crowd[0]!)}'`);
    expect(post!.photos).toHaveLength(MAX_PHOTOS_PER_POST);
    expect(post!.photo_count).toBe(MAX_PHOTOS_PER_POST);
  });

  it("holds no school number anywhere", async () => {
    const numbers = (await db.query<{ school_number: string }>(`select school_number from public.profiles`)).rows.map((row) => row.school_number);
    const sent = JSON.stringify([await feedPosts(db, "admin"), await whole("admin"), await sharedPosts(db)]);
    expect(sent).not.toMatch(/school_number/);
    for (const number of numbers) expect(sent).not.toContain(`"${number}"`);
  });

  it("names everyone tagged across the post once, though only some photographs came with it", async () => {
    const tag = (photo: string, number: string) => `insert into public.photo_tags (photo_id, school_number) values ('${photo}', '${number}');`;
    const setup = tag(burst[0]!, "5003") + tag(burst[4]!, "5003") + tag(burst[4]!, "5005");
    const post = holding(await feedPosts(db, "member", "", setup), burst[0]!)!;
    expect(post.tagged_usernames).toEqual(["Lata", "Mira"]);
    expect(post.photos[0]!.tagged_usernames).toEqual(["Mira"]);
  });

  it("counts the likes of each photograph by itself, as photo_like_summary does", async () => {
    const posts = await feedPosts(db, "member");
    expect(holding(posts, shots.raviNew)!.photos[0]).toMatchObject({ like_count: 1, liked_by_me: true });
    expect(holding(posts, burst[0]!)!.photos.map((photo) => photo.like_count)).toEqual([0, 0]);
    const full = `p_post_id := '${await postOf(db, burst[0]!)}'`;
    const liked = (await feedPosts(db, "member", full, `insert into public.photo_likes (photo_id, profile_id) values ('${burst[4]}', '${people.admin}');`))[0]!;
    expect(liked.photos.map((photo) => photo.like_count)).toEqual([0, 0, 0, 0, 1]);
  });

  it("never asks for more likes at once than that function allows", () => {
    expect(PHOTO_PAGE_SIZE * POST_FIRST_PHOTOS).toBeLessThanOrEqual(PHOTO_PAGE_MAX);
    expect(MAX_PHOTOS_PER_POST).toBeLessThanOrEqual(PHOTO_PAGE_MAX);
  });
});

describe("what is hidden stays hidden", () => {
  it("never shows a removed photograph or post, and closes up around one removed from the middle", async () => {
    for (const as of readers) {
      const seen = photosOf(await whole(as));
      expect(seen).not.toContain(apart.removed);
      expect(seen).not.toContain(shots.raviRemoved);
    }
    const setup = `update public.photos set deleted_at = now() where id = '${burst[0]}';`;
    const post = holding(await feedPosts(db, "member", "", setup), burst[1]!)!;
    expect(post).toMatchObject({ photo_count: 4 });
    expect(post.photos.map(({ id }) => id)).toEqual([burst[1], burst[2]]);
    expect(photosOf(await feedPosts(db, "member", "", `update public.posts set deleted_at = now() where id = '${await postOf(db, burst[0]!)}';`))).not.toContain(burst[1]);
  });

  it("shows a held photograph in a post, counted and marked, only to its uploader and the admins", async () => {
    const setup = `update public.photos set moderation_status = 'quarantined' where id = '${burst[0]}';`;
    for (const as of ["uploader", "admin"] as const) expect(holding(await feedPosts(db, as, "", setup), burst[0]!)).toMatchObject({ photo_count: 5, held: true });
    const post = holding(await feedPosts(db, "member", "", setup), burst[1]!)!;
    expect(post).toMatchObject({ photo_count: 4, held: false });
    expect(post.photos[0]!.id).toBe(burst[1]);
  });

  it("hides a blocked member's posts, in the list and one at a time", async () => {
    const block = `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.ravi}');`;
    expect((await feedPosts(db, "member", "", block)).map((post) => post.uploader_id)).not.toContain(people.ravi);
    expect(await feedPosts(db, "member", `p_post_id := '${await postOf(db, burst[0]!)}'`, block)).toEqual([]);
  });

  it("gives nothing to a member still waiting, and refuses a visitor and the server's key", async () => {
    for (const as of ["pending", "newcomer"] as const) expect(await feedPosts(db, as)).toEqual([]);
    for (const as of ["visitor", "server"] as const) expect(await refusal(db, as, `select * from public.feed_posts()`)).toBe("42501");
  });
});

describe("the filters and the pages", () => {
  const covers = async (args: string) => (await feedPosts(db, "member", args)).map((post) => post.photos[0]!.id);

  it("finds posts by batch, occasion, decade, member and tagged school number", async () => {
    const all = await whole("member");
    const matching = (test: (post: SentPost) => boolean) => all.filter(test).map((post) => post.photos[0]!.id);
    expect(await covers(`p_batch := 1998`)).toEqual(matching((post) => post.batch_year === 1998));
    expect(await covers(`p_occasion := 'sports'`)).toEqual(expect.arrayContaining([burst[0], apart.late, crowd[0]]));
    expect(await covers(`p_house := 'karve'`)).toEqual([]);
    expect(await covers(`p_uploader := '${people.ravi}'`)).toEqual(matching((post) => post.uploader_id === people.ravi));
    expect(await covers(`p_school_number := '5003'`)).toEqual(matching((post) => post.uploader_id === people.mira || post.tagged_usernames.includes("Mira")));
    const inThe1990s = `update public.photos set capture_year = 1994 where id = '${burst[3]}';`;
    expect((await feedPosts(db, "member", `p_decade := 1990`, inThe1990s)).map((post) => post.photo_count)).toEqual([5]);
  });

  it("walks every post once with the cursor, though several were added at the same moment", async () => {
    const all = (await feedPosts(db, "member")).map(({ id }) => id);
    const walked: string[] = [];
    let after = "";
    for (let guard = 0; guard < all.length + 1; guard += 1) {
      const page: SentPost[] = await runAs(db, "member", `select *, created_at::text as created_at from public.feed_posts(p_limit := 2${after})`);
      const last = page.at(-1);
      if (!last) break;
      walked.push(...page.map(({ id }) => id));
      after = `, p_cursor_created_at := '${last.created_at}', p_cursor_id := '${last.id}'`;
    }
    expect(walked).toEqual(all);
  });

  it(`refuses a page of 0 or over ${PHOTO_PAGE_SIZE}, and half a cursor, for a member and for a family link`, async () => {
    for (const args of ["p_limit := 0", `p_limit := ${PHOTO_PAGE_SIZE + 1}`, "p_cursor_id := gen_random_uuid()", "p_cursor_created_at := now()"]) {
      expect({ args, code: await refusal(db, "member", `select * from public.feed_posts(${args})`) }).toEqual({ args, code: "22023" });
      expect({ args, code: await refusal(db, "server", `select * from public.shared_posts('${familyHash}', ${args})`) }).toEqual({ args, code: "22023" });
    }
  });

  it("pages by the index and not by reading every post", async () => {
    await db.exec("begin");
    try {
      await db.exec(`insert into public.posts (uploader_id, batch_year, created_at) select '${people.ravi}', 1961 + n % 40, now() - n * interval '1 hour' from generate_series(1, 5000) n; analyze public.posts`);
      const plan = async (sql: string) => (await db.query<{ "QUERY PLAN": string }>(`explain ${sql}`)).rows.map((row) => row["QUERY PLAN"]).join("\n");
      const order = "order by created_at desc, id desc limit 24";
      expect(await plan(`select id from public.posts where deleted_at is null ${order}`)).toContain("posts_feed_idx");
      expect(await plan(`select id from public.posts where deleted_at is null and batch_year = 1998 ${order}`)).toContain("posts_batch_feed_idx");
      expect(await plan(`select id from public.posts where uploader_id = '${people.mira}' and deleted_at is null ${order}`)).toContain("posts_uploader_feed_idx");
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("a batch family link", () => {
  it("shows exactly the photographs its one rule allows, in posts, with no member's name or number", async () => {
    const posts = await sharedPosts(db);
    const each = await Promise.all(posts.map(async ({ id }) => (await sharedPosts(db, `p_post_id := '${id}'`))[0]!));
    const allowed = (await db.query<{ id: string }>(`select id from public.share_link_photos($1)`, [familyHash])).rows.map(({ id }) => id);
    expect(allowed.length).toBeGreaterThan(burst.length);
    expect(photosOf(each).sort()).toEqual(allowed.sort());
    expect(holding(posts, burst[0]!)).toMatchObject({ caption: "Sports day", photo_count: 5 });
    expect(Object.keys(posts[0]!).sort()).toEqual(["batch_year", "caption", "created_at", "house", "id", "occasion", "photo_count", "photos"]);
    expect(Object.keys(posts[0]!.photos[0]!).sort()).toEqual(["capture_on", "capture_year", "height", "id", "updated_at", "width"]);
    expect(JSON.stringify(each)).not.toMatch(/Ravi|Mira|Lata|Admin/);
  });

  it("shows no other batch's post, asked for by its id, and nothing once the link is revoked", async () => {
    expect(await sharedPosts(db, `p_post_id := '${await postOf(db, crowd[0]!)}'`)).toEqual([]);
    expect(await sharedPosts(db, `p_post_id := '${await postOf(db, shots.raviHeld)}'`)).toEqual([]);
    expect(await sharedPosts(db, "", `update public.share_links set revoked_at = now() where token_hash = '${familyHash}';`)).toEqual([]);
  });

  it("answers the server only", async () => {
    for (const as of ["visitor", "member", "admin"] as const) expect(await refusal(db, as, `select * from public.shared_posts('${familyHash}')`)).toBe("42501");
  });
});

describe("the two older functions, which read the caption from the post now", () => {
  it("gives a photograph's own page its post's caption", async () => {
    const setup = `update public.photos set occasion_note = null where id = '${burst[1]}';`;
    const [row] = await runAs<{ occasion_note: string }>(db, "member", `select * from public.feed_photos(p_photo_id := '${burst[1]}', p_limit := 1)`, setup);
    expect(row!.occasion_note).toBe("Sports day");
  });

  it("gives the review list it too", async () => {
    const setup = `update public.photos set occasion_note = null, moderation_status = 'quarantined' where id = '${burst[1]}';`;
    const rows = await runAs<{ id: string; occasion_note: string }>(db, "admin", `select * from public.held_photos()`, setup);
    expect(rows.find((row) => row.id === burst[1])!.occasion_note).toBe("Sports day");
  });
});
