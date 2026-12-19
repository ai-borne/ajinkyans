import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asMember,
  census,
  droppedFunctions,
  idsOf,
  oldReadRule,
  openCaptainWorld,
  people,
  shots,
  statusOf,
} from "./former-captain-fixture";

// Phase 4: the batch captain role is gone. A former captain must have exactly a vouched member's rights: no held
// photograph of their batch, no release, no removal. Admins alone see, release and remove; uploaders still see their own.
let before: PGlite;
let db: PGlite;

beforeAll(async () => {
  [before, db] = await Promise.all([openCaptainWorld({ migrated: false }), openCaptainWorld({ migrated: true })]);
}, 120_000);
afterAll(async () => {
  await Promise.all([before?.close(), db?.close()]);
});

const roleOf = async (who: string) =>
  (await db.query<{ role: string }>(`select role::text from public.profiles where id = $1`, [who])).rows[0]?.role;
const see = (who: string) => idsOf(db, who, `select id from public.photos`);
const search = (who: string) => idsOf(db, who, `select id from public.search_photos()`);
const held = (who: string) => idsOf(db, who, `select id from public.held_photos()`);
const remove = async (who: string, photo: string) =>
  (await asMember<{ r: string | null }>(db, who, `select public.remove_photo($1) as r`, [photo])).rows[0]?.r ?? null;
const release = (who: string, photo: string) =>
  asMember(db, who, `update public.photos set moderation_status = 'clear' where id = $1 returning id`, [photo]);
const directRemove = (who: string, photo: string) =>
  asMember(db, who, `update public.photos set deleted_at = now(), deleted_by = $2 where id = $1 returning id`, [photo, who]);
const reset = (photo: string, status: string) =>
  db.query(`update public.photos set moderation_status = $2, deleted_at = null, deleted_by = null where id = $1`, [photo, status]);
const clearOnes = [shots.clearInA, shots.clearInB].sort();

describe("the control: before the migration, a captain had powers a member did not", () => {
  it("saw and searched held photographs of their batch and of their pass-out year, and could list them for review", async () => {
    const seen = await idsOf(before, people.captainA, `select id from public.photos`);
    expect(seen).toEqual(expect.arrayContaining([shots.heldInA, shots.heldByYear]));
    expect(await idsOf(before, people.captainA, `select id from public.held_photos()`)).toContain(shots.heldInA);
  });
});

describe("a former captain after the migration", () => {
  it("is an ordinary alumnus, and the admin who held a seat is still an admin", async () => {
    expect(await roleOf(people.captainA)).toBe("alumnus");
    expect(await roleOf(people.captainB)).toBe("alumnus");
    expect(await roleOf(people.admin)).toBe("admin");
  });

  it("cannot see a held photograph of their batch or year through the table, search_photos or held_photos", async () => {
    for (const look of [see, search]) {
      const seen = await look(people.captainA);
      expect(seen).not.toContain(shots.heldInA);
      expect(seen).not.toContain(shots.heldByYear);
    }
    expect(await held(people.captainA)).toEqual([]);
  });

  it("sees exactly what a vouched member sees, plus the photograph they uploaded themselves", async () => {
    expect(await see(people.member)).toEqual(clearOnes);
    expect(await see(people.captainA)).toEqual([...clearOnes, shots.ownHeld].sort());
    expect(await search(people.captainA)).toEqual([...clearOnes, shots.ownHeld].sort());
    expect(await see(people.captainB)).toEqual(clearOnes);
  });

  it("cannot release a held photograph of their batch by a direct update", async () => {
    expect((await release(people.captainA, shots.heldInA)).rows).toEqual([]);
    expect((await release(people.captainB, shots.heldInB)).rows).toEqual([]);
    expect((await statusOf(db, shots.heldInA))?.s).toBe("quarantined");
    expect((await statusOf(db, shots.heldInB))?.s).toBe("pending");
  });

  it("is stopped by the release guard too, even if a row rule ever let the update through", async () => {
    await db.exec(`create policy zz_open on public.photos for all to authenticated using (true) with check (true)`);
    try {
      await expect(release(people.captainA, shots.heldInA)).rejects.toMatchObject({
        code: "42501",
        message: expect.stringContaining("Only an admin can release a held photograph"),
      });
    } finally {
      await db.exec(`drop policy zz_open on public.photos`);
    }
    expect((await statusOf(db, shots.heldInA))?.s).toBe("quarantined");
  });

  it("cannot remove a clear photograph of their batch through remove_photo or a direct update", async () => {
    expect(await remove(people.captainA, shots.clearInA)).toBeNull();
    expect((await directRemove(people.captainA, shots.clearInA)).rows).toEqual([]);
    expect(await remove(people.captainB, shots.clearInB)).toBeNull();
    expect((await statusOf(db, shots.clearInA))?.d).toBeNull();
  });

  it("still uploads and tags like any vouched member", async () => {
    await asMember(
      db,
      people.captainA,
      `insert into public.photos (id, uploader_id, display_key, master_key) values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp')`,
      [shots.spare, people.captainA],
    );
    await asMember(db, people.captainA, `insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '1004', $2)`, [
      shots.clearInB,
      people.captainA,
    ]);
    expect(await see(people.captainA)).toContain(shots.spare);
    await db.query(`delete from public.photo_tags where photo_id = $1 and school_number = '1004'`, [shots.clearInB]);
    await db.query(`delete from public.notifications where photo_id = $1 and school_number = '1004'`, [shots.clearInB]);
    await db.query(`delete from public.photos where id = $1`, [shots.spare]);
  });
});

describe("uploaders and admins after the migration", () => {
  it("lets an uploader still see their own held photographs, and nobody else's", async () => {
    expect(await see(people.uploader)).toEqual([...clearOnes, shots.heldInA, shots.heldInB].sort());
    expect(await held(people.uploader)).toEqual([]);
  });

  it("lets an admin see every held photograph, list them, release one and remove one", async () => {
    expect(await held(people.admin)).toEqual([shots.heldInA, shots.heldInB, shots.heldByYear, shots.ownHeld].sort());
    expect((await release(people.admin, shots.heldInB)).rows).toHaveLength(1);
    expect(await remove(people.admin, shots.clearInB)).toBe(shots.clearInB);
    await reset(shots.heldInB, "pending");
    await reset(shots.clearInB, "clear");
  });

  it("shows nothing to a pending member, or to a call with no member behind it", async () => {
    expect(await see(people.pending)).toEqual([]);
    expect(await idsOf(db, "", `select id from public.photos`)).toEqual([]);
  });
});

describe("what the migration removes for good", () => {
  it("drops appoint_captain, captain_review_enabled, can_moderate_photo and the old read rule", async () => {
    const left = await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)`, [
      [...droppedFunctions],
    ]);
    expect(left.rows).toEqual([]);
    expect((await db.query(`select to_regprocedure($1) as f`, [oldReadRule])).rows[0]).toEqual({ f: null });
    expect((await db.query(`select count(*)::int as n from public.app_flags where key = 'captain_review'`)).rows[0]).toEqual({ n: 0 });
  });

  it("refuses to make anyone a captain again, the service key and the SQL editor included", async () => {
    await db.exec("begin");
    try {
      await db.exec(`select set_config('ajinkyans.privileged', '1', true)`);
      await expect(db.query(`update public.profiles set role = 'captain' where id = $1`, [people.member])).rejects.toMatchObject({
        code: "23514",
      });
    } finally {
      await db.exec("rollback");
    }
  });

  it("keeps the old seats in retired_batch_captains, which no signed-in member can read", async () => {
    const seats = await db.query(`select passout_year, profile_id from public.retired_batch_captains order by passout_year`);
    expect(seats.rows).toHaveLength(3);
    await expect(asMember(db, people.admin, `select * from public.retired_batch_captains`)).rejects.toMatchObject({ code: "42501" });
    expect((await db.query(`select to_regclass('public.batch_captains') as t`)).rows[0]).toEqual({ t: null });
  });

  it("changes no photograph, tag or notice, and no profile beyond the role", async () => {
    const [was, now] = [await census(before), await census(db)];
    expect(now.photos).toEqual(was.photos);
    expect([now.tags, now.notices]).toEqual([was.tags, was.notices]);
    const unrole = (rows: { id: string; status: string }[]) => rows.map(({ id, status }) => ({ id, status }));
    expect(unrole(now.profiles)).toEqual(unrole(was.profiles));
  });
});
