import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB_ERROR_CODES, MAX_PHOTOS_PER_POST, UPLOAD_BURST_LIMIT } from "./constants";
import {
  actAs, burst, callers, codeOf, crowd, feedPosts, joinSql, keyNo, openPostsWorld, people, photoNo, postOf, refusal, runAs, shots, story, uploadSql,
} from "./posts-fixture";

// What a member may do with a post: make one by its key, add photographs to their own, and remove their own. Everything else
// is refused by the database itself, whatever the app asks.
let db: PGlite;
beforeAll(async () => {
  db = await openPostsWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const join = async (as: "uploader" | "member", key = keyNo(1)) => (await actAs<{ id: string | null }>(db, as, joinSql(key)))[0]!.id;
const add = (as: "uploader" | "member", id: string, by: string, post: string | null, position = 0) => actAs(db, as, uploadSql(id, by, post, position));

describe("one key makes one post", () => {
  it("puts two photographs with the same key in one post, with the caption said once, on the post", () =>
    story(db, async () => {
      const first = await join("uploader");
      await add("uploader", photoNo(60), people.ravi, first, 0);
      const second = await join("uploader");
      await add("uploader", photoNo(61), people.ravi, second, 1);
      expect(second).toBe(first);
      const [post] = await actAs<{ caption: string; photo_count: number; photos: { id: string }[] }>(db, "uploader", `select * from public.feed_posts(p_post_id := '${first}')`);
      expect(post).toMatchObject({ caption: "Trek to the fort", photo_count: 2 });
      expect(post!.photos.map(({ id }) => id)).toEqual([photoNo(60), photoNo(61)]);
      const { rows } = await db.query(`select occasion_note, batch_year, occasion from public.photos where post_id = $1`, [first]);
      // The post's own batch and occasion, though the upload said another batch.
      expect(rows).toEqual([1, 2].map(() => ({ occasion_note: null, batch_year: 1998, occasion: "trek" })));
    }));

  it("makes no second post for a retry, and keeps the first one's words", () =>
    story(db, async () => {
      const first = await join("uploader");
      const again = await actAs<{ id: string }>(db, "uploader", joinSql(keyNo(1), "p_caption := 'Other words'"));
      expect(again[0]!.id).toBe(first);
      const { rows } = await db.query(`select caption from public.posts where post_key = $1`, [keyNo(1)]);
      expect(rows).toEqual([{ caption: "Trek to the fort" }]);
    }));

  it("keeps two members' posts apart when their keys are the same, so a key says nothing about anybody", () =>
    story(db, async () => {
      expect(await join("member")).not.toBe(await join("uploader"));
    }));

  it("gives nothing for a removed post, so a late retry cannot bring it back", () =>
    story(db, async () => {
      const post = await join("uploader");
      await add("uploader", photoNo(60), people.ravi, post);
      await actAs(db, "uploader", `select public.remove_post('${post}')`);
      expect(await join("uploader")).toBeNull();
      await db.exec("savepoint before");
      expect(await codeOf(add("uploader", photoNo(61), people.ravi, post))).toBe("42501");
      await db.exec("rollback to savepoint before");
    }));

  it("refuses a pending member, a visitor and the server, a missing key, and a caption longer than it may be", async () => {
    for (const as of ["pending", "newcomer", "visitor", "server"] as const) expect({ as, code: await refusal(db, as, joinSql(keyNo(1))) }).toEqual({ as, code: "42501" });
    expect(await refusal(db, "member", `select public.join_post(null)`)).toBe("22023");
    expect(await refusal(db, "member", joinSql(keyNo(1), `p_caption := repeat('a', 161)`))).toBe("23514");
  });

  it("stops a member who makes posts faster than anybody uploads", () =>
    story(db, async () => {
      // Somebody with no photographs of their own, so only these count.
      for (let n = 0; n < UPLOAD_BURST_LIMIT; n += 1) await actAs(db, "formerCaptain", `select public.join_post(gen_random_uuid())`);
      expect(await codeOf(actAs(db, "formerCaptain", joinSql(keyNo(1))))).toBe(DB_ERROR_CODES.tooMany);
    }));
});

describe("a photograph sent without a post, by a page or a server from before this phase", () => {
  it("gets a post of its own, which takes its details and its caption", () =>
    story(db, async () => {
      await actAs(db, "uploader", `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, occasion, occasion_note, moderation_status)
        values ('${photoNo(62)}', '${people.ravi}', 'photos/${photoNo(62)}/display.webp', 'photos/${photoNo(62)}/master.jpg', 1998, 'mess', ' Sunday lunch ', 'pending')`);
      const { rows } = await db.query(`select caption, batch_year, occasion, uploader_id from public.posts where id = $1`, [await postOf(db, photoNo(62))]);
      expect(rows).toEqual([{ caption: "Sunday lunch", batch_year: 1998, occasion: "mess", uploader_id: people.ravi }]);
    }));

  it("leaves no post behind when the photograph itself is refused", () =>
    story(db, async () => {
      const count = async () => (await db.query<{ n: number }>(`select count(*)::int as n from public.posts`)).rows[0]!.n;
      const before = await count();
      await db.exec("savepoint before");
      expect(await codeOf(add("member", photoNo(62), people.ravi, null))).toBe("42501");
      await db.exec("rollback to savepoint before");
      expect(await count()).toBe(before);
    }));
});

describe("whose post it is", () => {
  it("lets no member add a photograph to somebody else's post, under either name", async () => {
    const ravis = await postOf(db, burst[0]!);
    for (const by of [people.mira, people.ravi]) expect(await refusal(db, "member", uploadSql(photoNo(63), by, ravis, 9))).toBe("42501");
  });

  it("ties a photograph to its own uploader's post even for the owner of the tables", async () => {
    const ravis = await postOf(db, burst[0]!);
    expect(await codeOf(db.query(`update public.photos set post_id = $1 where id = $2`, [ravis, shots.miraIn2004]))).toBe("23503");
  });

  it("lets nobody write a post, or move a photograph between posts, directly", async () => {
    const post = await postOf(db, burst[0]!);
    for (const as of ["uploader", "admin"] as const) {
      for (const sql of [
        `insert into public.posts (uploader_id) values ('${callers[as]}')`,
        `update public.posts set caption = 'mine now' where id = '${post}'`,
        `update public.posts set deleted_at = null where id = '${post}'`,
        `delete from public.posts where id = '${post}'`,
        `update public.photos set post_id = null where id = '${burst[0]}'`,
        `update public.photos set position = 3 where id = '${burst[0]}'`,
        `select post_key from public.posts`,
        `select deleted_by from public.posts`,
      ]) {
        expect({ as, sql, code: await refusal(db, as, sql) }).toEqual({ as, sql, code: "42501" });
      }
    }
    for (const as of ["visitor", "server"] as const) expect(await refusal(db, as, `select id from public.posts`)).toBe("42501");
  });

  it(`never holds more than ${MAX_PHOTOS_PER_POST}`, () =>
    story(db, async () => {
      const post = await join("uploader");
      for (let n = 0; n < MAX_PHOTOS_PER_POST; n += 1) await add("uploader", photoNo(60 + n), people.ravi, post, n);
      expect(await codeOf(add("uploader", photoNo(99), people.ravi, post, MAX_PHOTOS_PER_POST))).toBe(DB_ERROR_CODES.postFull);
    }));
});

describe("removing", () => {
  const live = async (post: string) => (await db.query(`select id from public.photos where post_id = $1 and deleted_at is null`, [post])).rows.length;
  const removed = async (post: string) => (await db.query<{ by: string | null }>(`select deleted_by as by from public.posts where id = $1 and deleted_at is not null`, [post])).rows[0];

  it("takes a post's photographs with it, for its uploader and for an admin, and leaves every other post", () =>
    story(db, async () => {
      const post = await postOf(db, burst[0]!);
      const others = (await db.query(`select id from public.photos where post_id <> $1 and deleted_at is null`, [post])).rows.length;
      expect(await actAs(db, "uploader", `select public.remove_post('${post}') as id`)).toEqual([{ id: post }]);
      expect(await live(post)).toBe(0);
      expect(await removed(post)).toEqual({ by: people.ravi });
      expect((await db.query(`select id from public.photos where post_id <> $1 and deleted_at is null`, [post])).rows.length).toBe(others);
      for (const as of ["uploader", "admin", "member"] as const) {
        const rows = await actAs<{ id: string }>(db, as, `select id from public.photos where post_id = '${post}' union all select id from public.posts where id = '${post}'`);
        expect({ as, rows }).toEqual({ as, rows: [] });
      }
      const mirasPost = await postOf(db, shots.miraIn2004);
      expect(await actAs(db, "admin", `select public.remove_post('${mirasPost}') as id`)).toEqual([{ id: mirasPost }]);
    }));

  it("does nothing for another member, a pending one, or a post already removed", async () => {
    const post = await postOf(db, burst[0]!);
    for (const as of ["member", "formerCaptain", "pending", "newcomer"] as const) {
      expect({ as, rows: await runAs(db, as, `select public.remove_post('${post}') as id`) }).toEqual({ as, rows: [{ id: null }] });
    }
    for (const as of ["visitor", "server"] as const) expect(await refusal(db, as, `select public.remove_post('${post}')`)).toBe("42501");
    expect(await live(post)).toBe(burst.length);
    await story(db, async () => {
      await actAs(db, "uploader", `select public.remove_post('${post}')`);
      const { rows: first } = await db.query(`select deleted_at from public.posts where id = $1`, [post]);
      expect(await actAs(db, "admin", `select public.remove_post('${post}') as id`)).toEqual([{ id: null }]);
      expect((await db.query(`select deleted_at from public.posts where id = $1`, [post])).rows).toEqual(first);
    });
  });

  it("removes the post with its last photograph, and not before", () =>
    story(db, async () => {
      const post = await postOf(db, burst[0]!);
      for (const id of burst.slice(1)) {
        await actAs(db, "admin", `select public.remove_photo('${id}')`);
        expect(await removed(post)).toBeUndefined();
      }
      await actAs(db, "admin", `select public.remove_photo('${burst[0]}')`);
      expect(await removed(post)).toEqual({ by: people.admin });
    }));

  it("leaves a member no other way to remove one photograph than before: only an admin may", async () => {
    expect(await runAs(db, "uploader", `select public.remove_photo('${burst[0]}') as id`)).toEqual([{ id: null }]);
  });

  it("goes with its member's account, and only theirs", () =>
    story(db, async () => {
      const miras = (await db.query(`select id from public.posts where uploader_id = $1`, [people.mira])).rows.length;
      await db.query(`delete from auth.users where id = $1`, [people.ravi]);
      expect((await db.query(`select id from public.posts where uploader_id = $1`, [people.ravi])).rows).toEqual([]);
      expect((await db.query(`select id from public.posts where uploader_id = $1`, [people.mira])).rows).toHaveLength(miras);
    }));
});

describe("who may read a post", () => {
  const readable = async (as: "uploader" | "member" | "admin" | "pending", photo: string, setup = "") =>
    (await runAs(db, as, `select id from public.posts where id = '${await postOf(db, photo)}'`, setup)).length === 1;

  it("shows a held photograph's post to its uploader and the admins, and to nobody else", async () => {
    expect(await readable("uploader", shots.raviHeld)).toBe(true);
    expect(await readable("admin", shots.raviHeld)).toBe(true);
    expect(await readable("member", shots.raviHeld)).toBe(false);
  });

  it("shows nothing to a member still waiting, nothing removed to anybody, and nothing of a member they blocked", async () => {
    expect(await readable("member", burst[0]!)).toBe(true);
    expect(await readable("pending", burst[0]!)).toBe(false);
    for (const as of ["uploader", "admin", "member"] as const) expect(await readable(as, shots.raviRemoved)).toBe(false);
    const block = `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.ravi}');`;
    expect(await readable("member", burst[0]!, block)).toBe(false);
    expect((await feedPosts(db, "member", "", block)).some((post) => post.uploader_id === people.ravi)).toBe(false);
  });

  it("hides a post whose photographs are all held by reports, though it stays its uploader's", async () => {
    const hold = `update public.photos set moderation_status = 'quarantined' where id = any ('{${crowd.join(",")}}'::uuid[]);`;
    expect(await readable("uploader", crowd[0]!)).toBe(true);
    expect(await readable("uploader", crowd[0]!, hold)).toBe(false);
    expect(await readable("member", crowd[0]!, hold)).toBe(true);
  });
});
