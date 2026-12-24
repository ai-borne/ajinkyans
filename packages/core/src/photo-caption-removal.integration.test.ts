import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import {
  captionRemovalDown, captionRemovalPost, captionRemovalPre, captionRemovalUp, openCaptionRemovalWorld, strandWords,
} from "./photo-caption-removal-fixture";
import { actAs, burst, codeOf, familyHash, feedPosts, joinSql, keyNo, people, photoNo, runAs, sharedPosts, story, uploadSql } from "./posts-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";
import { asService } from "./former-captain-fixture";

// The old caption column and the family link's old list are removed: nothing a member sees may change, no caption may be lost, and
// uploads go on. Each database is compared with itself, because each was filled at its own moment.
let before: PGlite;
let after: PGlite;
let undone: PGlite;
type Seen = Awaited<ReturnType<typeof seen>>;
let was: { after: Seen; undone: Seen };
let kept: string[];

/** Everything the lists answer, for a member, an admin and a family visitor, and what each photograph and post holds. */
async function seen(db: PGlite) {
  return {
    feed: await feedPosts(db, "member"),
    whole: await feedPosts(db, "member", `p_post_id := (select post_id from public.photos where id = '${burst[0]}')`),
    single: await runAs(db, "member", `select * from public.feed_photos()`),
    held: await runAs(db, "admin", `select * from public.held_photos()`),
    family: await sharedPosts(db),
    posts: (await db.query(`select * from public.posts order by id`)).rows,
    photos: (await db.query(`select id, post_id, position, updated_at::text, deleted_at from public.photos order by id`)).rows,
  };
}

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openCaptionRemovalWorld({ migrated: false })));
  was = { after: await seen(after), undone: await seen(undone) };
  kept = keep(await runChecks(after, captionRemovalPre()));
  await after.exec(captionRemovalUp());
  await after.exec(captionRemovalUp());
  await undone.exec(captionRemovalUp());
  await undone.exec(captionRemovalDown());
  await undone.exec(captionRemovalDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

const hasColumn = async (db: PGlite) =>
  (await db.query(`select 1 from pg_attribute where attrelid = 'public.photos'::regclass and attname = 'occasion_note' and not attisdropped`)).rows.length === 1;

describe("the removal, even run twice", () => {
  it("takes the column and the old list away, and changes no answer, caption or picture's version", async () => {
    expect(await hasColumn(after)).toBe(false);
    expect((await after.query(`select to_regprocedure('public.shared_photos(text,timestamptz,uuid,integer)') as fn`)).rows).toEqual([{ fn: null }]);
    expect(await seen(after)).toEqual(was.after);
    expect(was.after.family.length).toBeGreaterThan(0);
    expect(was.after.whole[0]).toMatchObject({ caption: "Sports day", photo_count: burst.length });
  });

  it("stops, changing nothing, when words are only on a photograph", async () => {
    await story(before, async () => {
      await strandWords(before);
      await before.exec("savepoint words");
      await expect(before.exec(captionRemovalUp())).rejects.toThrow(/only on its photograph/);
      await before.exec("rollback to savepoint words");
      expect(await hasColumn(before)).toBe(true);
    });
  });

  it("still saves an upload into its post, with the post's details, and gives one that names none a post of its own", async () => {
    await story(after, async () => {
      const [post] = await actAs<{ id: string }>(after, "uploader", joinSql(keyNo(1)));
      const me = (await actAs<{ id: string }>(after, "uploader", `select auth.uid() as id`))[0]!.id;
      await actAs(after, "uploader", uploadSql(photoNo(90), me, post!.id));
      await actAs(after, "uploader", uploadSql(photoNo(91), me, null));
      const { rows } = await after.query(
        `select o.caption, p.batch_year, p.occasion, o.id = $1 as joined from public.photos p join public.posts o on o.id = p.post_id where p.id = any($2) order by p.id`,
        [post!.id, [photoNo(90), photoNo(91)]],
      );
      expect(rows).toEqual([
        { caption: "Trek to the fort", batch_year: 1998, occasion: "trek", joined: true },
        { caption: null, batch_year: 2004, occasion: null, joined: false },
      ]);
    });
  });

  it("still refuses a photograph for somebody else's post", async () => {
    await story(after, async () => {
      const [post] = await actAs<{ id: string }>(after, "uploader", joinSql(keyNo(2)));
      const other = people.ravi === (await actAs<{ id: string }>(after, "uploader", `select auth.uid() as id`))[0]!.id ? people.mira : people.ravi;
      expect(await codeOf(after.query(uploadSql(photoNo(92), other, post!.id)))).toBe("42501");
    });
  });
});

describe("the checks around it", () => {
  it("only read, say ok to every check, and carry the same KEEP rows", async () => {
    for (const sql of [captionRemovalPre(), captionRemovalPost()]) onlyReads(sql);
    const pre = await runChecks(before, captionRemovalPre());
    const post = await runChecks(after, captionRemovalPost());
    expect([failing(pre), failing(post)]).toEqual([[], []]);
    expect([oks(pre).length, oks(post).length]).toEqual([5, 5]);
    expect(kept).toHaveLength(5);
    expect(keep(post)).toEqual(kept);
  });

  it("the pre-check says so when words would be lost, and once the removal is applied", async () => {
    await story(before, async () => {
      await strandWords(before);
      const rows = (await before.query<{ n: number; ok: boolean | null }>(captionRemovalPre())).rows;
      expect(rows.filter(({ ok }) => ok === false).map(({ n }) => n)).toEqual([3]);
    });
    expect(failing(await runChecks(after, captionRemovalPre()))).toEqual([1, 2]);
  });

  it("the post-check says so when it has not been applied, or a right or a trigger is not as it was", async () => {
    expect(failing(await runChecks(before, captionRemovalPost()))).toEqual([1, 2, 3]);
    const changes: [string, number][] = [
      [`grant execute on function public.photo_joins_post() to authenticated`, 3],
      [`alter table public.photos disable trigger photos_join_post`, 4],
      [`alter table public.photos disable trigger photos_touch_updated_at`, 4],
      [`grant execute on function public.shared_posts(text, timestamptz, uuid, integer, uuid) to anon`, 5],
    ];
    for (const [change, row] of changes) {
      await story(after, async () => {
        await after.exec(change);
        const rows = (await after.query<{ n: number; ok: boolean | null }>(captionRemovalPost())).rows;
        expect({ change, failing: rows.filter(({ ok }) => ok === false).map(({ n }) => n) }).toEqual({ change, failing: [row] });
      });
    }
  });
});

describe("the rollback", () => {
  it("leaves the functions, rights and rules as they were and the lists' answers the same, even run twice", async () => {
    const [then, now] = [before, undone].map((db) => catalogue(db)) as Promise<{ functions: unknown; triggers: string[] }>[];
    const sorted = ({ triggers, ...rest }: { triggers: string[] }) => ({ ...rest, triggers: [...triggers].sort() });
    expect(sorted(await now!)).toEqual(sorted(await then!));
    expect(await seen(undone)).toEqual(was.undone);
    expect(failing(await runChecks(undone, captionRemovalPre()))).toEqual([]);
  });

  it("puts every caption back on its photographs, and the old family list works again", async () => {
    const { rows } = await undone.query(`select 1 from public.photos p join public.posts o on o.id = p.post_id where p.occasion_note is distinct from o.caption`);
    expect(rows).toEqual([]);
    const listed = await asService<{ id: string }>(undone, `select id from public.shared_photos($1)`, [familyHash]);
    expect(listed.rows.length).toBeGreaterThan(0);
  });
});
