import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { READING_PACE, TAG_REMOVALS_PER_HOUR } from "./constants";
import { SLOW_DOWN_CODE } from "./database-refusals";
import { actAs, callers, codeOf, runAs, story, type Caller } from "./posts-fixture";
import {
  addTags, at, confirming, listSql, noTags, NUMBERS, numbersOn, openTagWorld, people, PHOTO, OTHER_PHOTO, remove, removeSql, rowsOf, tagNo, tagSql,
  type RemovableRow,
} from "./remove-tags-fixture";

// Who may take a tag off a photograph: the member it names, whoever added it, whoever posted the photograph, and an admin. Row 96. The
// database decides, so it holds for whoever calls it directly as well.
let db: PGlite;
beforeAll(async () => {
  db = await openTagWorld({ migrated: true });
}, 180_000);
afterAll(() => db?.close());

// The photograph is Ravi's. Mira ("member") is tagged by Ravi, Lata by Mira, Kiran by Ravi, and one number has no member.
const T = { mira: tagNo(1), lata: tagNo(2), kiran: tagNo(3), nobody: tagNo(4), orphan: tagNo(5) };
const tags =
  noTags +
  tagSql(T.mira, NUMBERS.mira, people.ravi) +
  tagSql(T.lata, NUMBERS.lata, people.mira) +
  tagSql(T.kiran, NUMBERS.kiran, people.ravi) +
  tagSql(T.nobody, NUMBERS.nobody, people.mira) +
  tagSql(T.orphan, "88", null);
/** In a transaction that is rolled back: what this caller's removal answered, and whether the tag is still there. */
async function tried(as: Caller, id: string, setup = "") {
  let result = { answered: "" as string | null, there: true };
  await story(db, async () => {
    await db.exec(tags + setup);
    const answered = await remove(db, as, id);
    result = { answered, there: (await rowsOf(db, `select 1 from public.photo_tags where id = '${id}'`)).length === 1 };
  });
  return result;
}
const removed = (id: string) => ({ answered: id, there: false });
const refused = { answered: null, there: true };

describe("removing a tag", () => {
  it.each([
    ["the member it names", "member", T.mira],
    ["whoever added it", "member", T.lata],
    ["whoever added it, on a number no member has", "member", T.nobody],
    ["whoever posted the photograph", "uploader", T.lata],
    ["whoever posted the photograph, on a number no member has", "uploader", T.nobody],
    ["an admin", "admin", T.kiran],
    ["an admin, on a number no member has", "admin", T.nobody],
    ["whoever posted it, when the one who added it has left", "uploader", T.orphan],
    ["an admin, when the one who added it has left", "admin", T.orphan],
  ] as [string, Caller, string][])("is done for %s", async (_who, as, id) => {
    expect(await tried(as, id)).toEqual(removed(id));
  });

  it.each([
    ["another member", "member", T.kiran],
    ["another member, when the one who added it has left", "member", T.orphan],
    ["a member who is only tagged beside it", "formerCaptain", T.mira],
    ["somebody without a profile", "newcomer", T.mira],
  ] as [string, Caller, string][])("is refused for %s, and the tag stays", async (_who, as, id) => {
    expect(await tried(as, id)).toEqual(refused);
  });

  it("is refused for a member who is not confirmed, whichever of the four they are, and works while confirming is off", async () => {
    const theirs = [`update public.photo_tags set created_by = '${people.pending}' where id = '${T.nobody}';`, `update public.photo_tags set school_number = (select school_number from public.profiles where id = '${people.pending}') where id = '${T.nobody}';`];
    for (const setup of theirs) {
      expect(await tried("pending", T.nobody, setup + confirming(true))).toEqual(refused);
      expect(await tried("pending", T.nobody, setup + confirming(false))).toEqual(removed(T.nobody));
    }
  });

  it("cannot be called by a visitor or with the server's key", async () => {
    for (const as of ["visitor", "server"] as const) {
      for (const sql of [removeSql(T.mira), listSql()]) expect(await codeOf(runAs(db, as, sql, tags))).toBe("42501");
    }
  });

  it("answers the same for a tag that is not there, is on another photograph, or is on one that was taken down", async () => {
    expect((await tried("admin", tagNo(99))).answered).toBeNull();
    await story(db, async () => {
      await db.exec(tags);
      expect(await remove(db, "admin", T.mira, OTHER_PHOTO)).toBeNull();
    });
    expect(await tried("uploader", T.mira, `update public.photos set deleted_at = now(), deleted_by = '${people.ravi}' where id = '${PHOTO}';`)).toEqual(refused);
  });

  it("is the only way: nobody can delete a tag, or change one, in the table itself", async () => {
    for (const as of ["member", "uploader", "admin"] as Caller[]) {
      for (const sql of [`delete from public.photo_tags where id = '${T.mira}'`, `update public.photo_tags set school_number = '1' where id = '${T.mira}'`]) {
        expect(await codeOf(runAs(db, as, sql, tags)), as).toBe("42501");
      }
    }
  });

  it("has a limit for each member in an hour, and starts again in the next", async () => {
    const taken = (count: number, hour = "date_trunc('hour', now())") => `insert into public.tag_pace (member_id, hour, removed) values ('${callers.member}', ${hour}, ${count});`;
    expect(await tried("member", T.mira, taken(TAG_REMOVALS_PER_HOUR - 1))).toEqual(removed(T.mira));
    expect(await codeOf(tried("member", T.mira, taken(TAG_REMOVALS_PER_HOUR)))).toBe(SLOW_DOWN_CODE);
    expect(await tried("member", T.mira, taken(TAG_REMOVALS_PER_HOUR, "date_trunc('hour', now()) - interval '1 hour'"))).toEqual(removed(T.mira));
    expect(await tried("uploader", T.mira, taken(TAG_REMOVALS_PER_HOUR))).toEqual(removed(T.mira));
  });
});

describe("which tags a member may remove", () => {
  const list = async (as: Caller, setup = "") => (await runAs<RemovableRow>(db, as, listSql(), tags + at("/rpc/removable_tags") + setup)).map(({ name, own }) => [name, own]);

  it("names those and no others, says which is the member's own, and never who added one", async () => {
    expect(await list("member")).toEqual([["1204", false], ["Lata", false], ["Mira", true]]);
    expect(await list("uploader")).toEqual([["1204", false], ["88", false], ["Kiran", false], ["Lata", false], ["Mira", false]]);
    expect(await list("admin")).toEqual(await list("uploader"));
    expect(await list("formerCaptain")).toEqual([["Kiran", true]]);
    expect(await list("newcomer")).toEqual([]);
    const [row] = await runAs<RemovableRow>(db, "member", listSql(), tags + at("/rpc/removable_tags"));
    expect(Object.keys(row!)).toEqual(["id", "name", "own"]);
  });

  it("agrees with what is then done", async () => {
    for (const as of ["member", "uploader", "admin", "formerCaptain", "newcomer"] as Caller[]) {
      const rows = await runAs<RemovableRow>(db, as, listSql(), tags + at("/rpc/removable_tags"));
      for (const id of Object.values(T)) expect((await tried(as, id)).there, `${as} ${id}`).toBe(!rows.some((row) => row.id === id));
    }
  });

  it("gives nothing for a photograph the member may not see, and nothing to a member who is not confirmed", async () => {
    expect(await list("member", `update public.photos set moderation_status = 'pending' where id = '${PHOTO}';`)).toEqual([]);
    expect(await list("member", `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.ravi}');`)).toEqual([]);
    expect(await list("pending", confirming(true) + `update public.photo_tags set created_by = '${people.pending}';`)).toEqual([]);
  });

  it("counts as a page of names, against the same limit in an hour", async () => {
    const pages = (count: number) => `insert into public.reading_pace (member_id, hour, pages) values ('${callers.member}', date_trunc('hour', now()), ${count});`;
    expect(await list("member", pages(READING_PACE.limit - 1))).toHaveLength(3);
    expect(await codeOf(list("member", pages(READING_PACE.limit)))).toBe(SLOW_DOWN_CODE);
  });
});

describe("the record of admin actions", () => {
  const lines = () => rowsOf(db, "select action, done_by, admin_id, item_id, member_id from public.admin_actions order by id");
  async function recorded(as: Caller, id: string, setup = "") {
    let found: Record<string, unknown>[] = [];
    await story(db, async () => {
      await db.exec(tags + setup);
      expect(await remove(db, as, id)).toBe(id);
      found = await lines();
    });
    return found;
  }

  it("has one line, of ids alone, when an admin removes a tag that is not theirs", async () => {
    expect(await recorded("admin", T.kiran)).toEqual([{ action: "tag_removed", done_by: "admin", admin_id: people.admin, item_id: PHOTO, member_id: null }]);
  });

  it("has none for a tag the admin added, one of their own number, or one on their own photograph, and none for a member", async () => {
    const own = `update public.photo_tags set school_number = (select school_number from public.profiles where id = '${people.admin}') where id = '${T.nobody}';`;
    expect(await recorded("admin", T.kiran, `update public.photo_tags set created_by = '${people.admin}' where id = '${T.kiran}';`)).toEqual([]);
    expect(await recorded("admin", T.nobody, own)).toEqual([]);
    const theirPost = `update public.posts set uploader_id = '${people.admin}' where id = (select post_id from public.photos where id = '${PHOTO}');`;
    const theirPhoto = `update public.photos set uploader_id = '${people.admin}' where post_id = (select post_id from public.photos where id = '${PHOTO}');`;
    expect(await recorded("admin", T.kiran, `set local session_replication_role = replica; ${theirPost} ${theirPhoto} set local session_replication_role = origin;`)).toEqual([]);
    for (const [as, id] of [["member", T.mira], ["member", T.lata], ["uploader", T.lata]] as [Caller, string][]) expect(await recorded(as, id)).toEqual([]);
  });

  it("has none for what was refused", async () => {
    await story(db, async () => {
      await db.exec(tags);
      await remove(db, "member", T.kiran);
      expect(await lines()).toEqual([]);
    });
  });
});

describe("after a tag is gone", () => {
  it("the lists say so, and the photograph is no longer found by that number", async () => {
    await story(db, async () => {
      await db.exec(tags);
      await remove(db, "uploader", T.lata);
      await db.exec(at("/rpc/feed_photos"));
      const [photo] = await actAs<{ tagged_usernames: string[] }>(db, "member", `select tagged_usernames from public.feed_photos(p_photo_id := '${PHOTO}')`);
      expect(photo!.tagged_usernames).toEqual(["1204", "88", "Kiran", "Mira"]);
      expect(await actAs(db, "member", `select id from public.feed_photos(p_school_number := '${NUMBERS.lata}') where id = '${PHOTO}'`)).toEqual([]);
    });
  });

  it("there is room for another, up to the photograph's limit", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagSql(T.nobody, NUMBERS.nobody, people.mira) + `insert into public.photo_tags (photo_id, school_number, created_by) select '${PHOTO}', (70000 + n)::text, '${people.mira}' from generate_series(1, 19) n;`);
      await remove(db, "member", T.nobody);
      expect(await addTags(db, "member", people.mira, ["77"])).toEqual(["77"]);
      expect(await numbersOn(db)).toHaveLength(20);
    });
  });
});
