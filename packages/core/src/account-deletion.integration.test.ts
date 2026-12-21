import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  REFERENCES_AFTER,
  afterDeleting,
  extra,
  makeRole,
  miraRemoved,
  openDeletionWorld,
  people,
  rowCounts,
  shots,
} from "./account-deletion-fixture";
import { DB_ERROR_CODES } from "./constants";
import { newcomerId } from "./base-table-flows-fixture";

// Phase 14: deleting a member's account (Supabase's sign-in service removes the auth user) removes their profile, every
// photograph they posted and everything that hangs from either; other members' rows that only named them stay, with an
// empty pointer. The last admin cannot leave, and the whole-archive family link never outlives its maker.
let before: PGlite;
let after: PGlite;

beforeAll(async () => {
  [before, after] = await Promise.all([openDeletionWorld({ migrated: false }), openDeletionWorld({ migrated: true })]);
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

const one = async <T>(db: PGlite, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const ids = async (db: PGlite, sql: string, params: unknown[] = []) => (await one<{ id: string }>(db, sql, params)).map((row) => row.id);

// Every row, in every table that references a member, that still points at this one.
async function pointersAt(db: PGlite, who: string) {
  const left: Record<string, number> = {};
  for (const reference of Object.keys(REFERENCES_AFTER)) {
    const [table, column] = reference.split(".");
    const [row] = await one<{ n: number }>(db, `select count(*)::int as n from public.${table} where ${column} = $1`, [who]);
    if (row?.n) left[reference] = row.n;
  }
  return left;
}

describe("on the database as it is live", () => {
  it("an account cannot be deleted while the member has posted, tagged, vouched or held a captain's seat", async () => {
    for (const who of [people.ravi, people.mira, extra.formerCaptain]) {
      expect({ who, outcome: (await afterDeleting(before, who, async () => null)).outcome }).toEqual({ who, outcome: "23503" });
    }
  });
});

describe("deleting an uploader's account", () => {
  const read = (db: PGlite) => async () => ({
    profile: await ids(db, `select id from public.profiles where id = $1`, [people.ravi]),
    photos: await ids(db, `select id from public.photos where uploader_id = $1 or id = any($2)`, [
      people.ravi,
      [shots.raviOld, shots.raviNew, shots.raviHeld, shots.raviRemoved],
    ]),
    pointers: await pointersAt(db, people.ravi),
    likesOnTheirs: await one(db, `select 1 from public.photo_likes where photo_id = any($1)`, [[shots.raviOld, shots.raviNew]]),
    tagsOnTheirs: await one(db, `select 1 from public.photo_tags where photo_id = any($1)`, [[shots.raviOld, shots.raviNew]]),
    reportsOnTheirs: await one(db, `select 1 from public.photo_reports where photo_id = $1`, [shots.raviOld]),
    noticesOnTheirs: await one(db, `select 1 from public.notifications where photo_id = any($1)`, [[shots.raviOld, shots.raviNew]]),
  });

  it("removes the profile, every photograph they posted (held and removed ones too) and every row pointing at them", async () => {
    const { outcome, seen } = await afterDeleting(after, people.ravi, read(after));
    expect(outcome).toBe("ran");
    expect(seen).toEqual({
      profile: [],
      photos: [],
      pointers: {},
      likesOnTheirs: [],
      tagsOnTheirs: [],
      reportsOnTheirs: [],
      noticesOnTheirs: [],
    });
  });

  it("takes other members' likes, tags and reports on those photographs with them, and nothing else of theirs", async () => {
    const miraLinks = await one(after, `select 1 from public.share_links where created_by = $1`, [people.mira]);
    const { seen } = await afterDeleting(after, people.ravi, async () => ({
      miraLikes: await one(after, `select photo_id from public.photo_likes where profile_id = $1`, [people.mira]),
      miraTags: await one(after, `select photo_id from public.photo_tags where created_by = $1`, [people.mira]),
      miraReports: await one(after, `select 1 from public.photo_reports where reporter_id = $1`, [people.mira]),
      miraLinks: await one(after, `select 1 from public.share_links where created_by = $1`, [people.mira]),
    }));
    expect(seen).toEqual({
      miraLikes: [],
      miraTags: [{ photo_id: shots.miraIn2004 }],
      miraReports: [],
      miraLinks,
    });
  });

  it("leaves other members' rows that only named them, with an empty pointer", async () => {
    const { seen } = await afterDeleting(after, people.ravi, async () => ({
      vouch: await one(after, `select subject_id, vouched_by from public.vouches where subject_id = $1`, [people.leaver]),
      tag: await one(after, `select photo_id, created_by from public.photo_tags where photo_id = $1`, [shots.miraIn1998]),
      removed: await one(after, `select deleted_by, deleted_at is not null as removed from public.photos where id = $1`, [miraRemoved]),
      othersPhotos: await ids(after, `select id from public.photos where uploader_id <> $1 order by id`, [people.ravi]),
    }));
    expect(seen).toEqual({
      vouch: [{ subject_id: people.leaver, vouched_by: null }],
      tag: [{ photo_id: shots.miraIn1998, created_by: null }],
      removed: [{ deleted_by: null, removed: true }],
      othersPhotos: [shots.miraIn1998, shots.miraIn2004, shots.miraPending, shots.noYear, miraRemoved].sort(),
    });
  });

  it("changes nothing else: every other member keeps their profile", async () => {
    const counts = await rowCounts(after);
    const { seen } = await afterDeleting(after, people.ravi, () => rowCounts(after));
    expect(seen?.profiles).toBe(counts.profiles - 1);
    expect(seen?.archive_glance).toBe(counts.archive_glance);
    expect(seen?.member_blocks).toBe(counts.member_blocks);
  });
});

describe("deleting a member who tagged, liked and reported another member's photograph", () => {
  it("removes their like, report and links, and keeps their tag on the other photograph without a maker", async () => {
    const raviLinks = await one(after, `select 1 from public.share_links where created_by = $1`, [people.ravi]);
    const { outcome, seen } = await afterDeleting(after, people.mira, async () => ({
      pointers: await pointersAt(after, people.mira),
      tagOnRavis: await one(after, `select school_number, created_by from public.photo_tags where photo_id = $1`, [shots.raviOld]),
      raviLinks: await one(after, `select 1 from public.share_links where created_by = $1`, [people.ravi]),
      raviPhotos: await ids(after, `select id from public.photos where uploader_id = $1`, [people.ravi]),
    }));
    expect(outcome).toBe("ran");
    expect(seen?.pointers).toEqual({});
    expect(seen?.tagOnRavis).toEqual([{ school_number: "5005", created_by: null }]);
    expect(seen?.raviLinks).toEqual(raviLinks);
    expect(seen?.raviPhotos).toHaveLength(4);
  });
});

describe("admins", () => {
  it("the last admin cannot delete their account, and nothing changes", async () => {
    const counts = await rowCounts(after);
    const { outcome } = await afterDeleting(after, people.admin, async () => null);
    expect(outcome).toBe(DB_ERROR_CODES.lastAdmin);
    expect(await rowCounts(after)).toEqual(counts);
  });

  it("an admin may leave while another admin stays; the family link they made moves to that admin and has ended", async () => {
    const { outcome, seen } = await afterDeleting(
      after,
      people.admin,
      async () => one(after, `select created_by, expires_at <= now() as ended from public.archive_glance`),
      makeRole(people.leaver, "admin"),
    );
    expect(outcome).toBe("ran");
    expect(seen).toEqual([{ created_by: people.leaver, ended: true }]);
  });

  it("two admins cannot both leave: the second is refused", async () => {
    const { outcome, seen } = await afterDeleting(
      after,
      people.admin,
      () =>
        after.query(`delete from auth.users where id = $1`, [people.leaver]).then(
          () => "ran",
          (error: { code?: string }) => String(error.code),
        ),
      makeRole(people.leaver, "admin"),
    );
    expect(outcome).toBe("ran");
    expect(seen).toBe(DB_ERROR_CODES.lastAdmin);
  });

  it("a family link made by a member who leaves moves to an admin and ends; with no admin at all, it goes", async () => {
    const madeByLata = `update public.archive_glance set created_by = '${people.leaver}';`;
    const glance = () => one(after, `select created_by, expires_at <= now() as ended from public.archive_glance`);
    expect((await afterDeleting(after, people.leaver, glance, madeByLata)).seen).toEqual([{ created_by: people.admin, ended: true }]);
    const noAdmin = `${madeByLata}${makeRole(people.admin, "alumnus")}`;
    expect((await afterDeleting(after, people.leaver, glance, noAdmin)).seen).toEqual([]);
  });
});

describe("every kind of member can delete their own account", () => {
  const kinds = {
    pending: people.pending,
    member: people.leaver,
    uploader: people.ravi,
    formerCaptain: extra.formerCaptain,
    newcomer: newcomerId,
  };

  for (const [kind, who] of Object.entries(kinds)) {
    it(`${kind}: the account and every row pointing at it go`, async () => {
      const { outcome, seen } = await afterDeleting(after, who, async () => ({
        user: await ids(after, `select id from auth.users where id = $1`, [who]),
        pointers: await pointersAt(after, who),
      }));
      expect({ kind, outcome, seen }).toEqual({ kind, outcome: "ran", seen: { user: [], pointers: {} } });
    });
  }

  it("the admin too, once another admin exists", async () => {
    const { outcome } = await afterDeleting(after, people.admin, async () => null, makeRole(people.mira, "admin"));
    expect(outcome).toBe("ran");
  });
});

describe("the captains' record kept since Phase 4", () => {
  it("is gone, so a former captain's account is no longer held by it", async () => {
    expect((await one(after, `select to_regclass('public.retired_batch_captains') as t`))[0]).toEqual({ t: null });
  });
});
