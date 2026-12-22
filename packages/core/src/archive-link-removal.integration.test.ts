import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { afterDeleting, makeRole } from "./account-deletion-fixture";
import { oldLinks, openRemovalWorld, removalUp } from "./archive-link-removal-fixture";
import { header, listed, people, shots } from "./share-links-fixture";

// Removed with the old links still inside their 72 hours, which is the harder case: nothing may open them afterwards.
let db: PGlite;
beforeAll(async () => {
  db = await openRemovalWorld({ migrated: true, live: true });
}, 120_000);
afterAll(async () => {
  await db.close();
});

const one = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];

describe("removing the old links", () => {
  it("drops the whole-archive link's table and its list function", async () => {
    expect(await one(`select to_regclass('public.archive_glance') as t`)).toEqual({ t: null });
    expect(await one(`select count(*)::int as n from pg_proc where proname = 'glance_photos'`)).toEqual({ n: 0 });
  });

  it("leaves no function that still names the table", async () => {
    expect(await one(`select count(*)::int as n from pg_proc where prosrc like '%archive_glance%'`)).toEqual({ n: 0 });
  });

  it("opens no old link of any kind: no header, no photograph, and no picture", async () => {
    for (const hash of [oldLinks.archive, oldLinks.member, oldLinks.photo]) {
      expect(await header(db, hash)).toEqual([]);
      expect(await listed(db, hash)).toEqual([]);
      expect((await db.query(`select public.share_link_shows($1, $2) as shows`, [hash, shots.raviNew])).rows).toEqual([{ shows: false }]);
    }
  });

  it("keeps a batch family link working, with only its batch's clear photographs", async () => {
    expect(await header(db, oldLinks.batch)).toHaveLength(1);
    expect(await listed(db, oldLinks.batch)).toEqual([shots.raviNew, shots.miraIn1998, shots.raviOld]);
  });

  it("keeps the guess counter the family links use", async () => {
    expect(await one(`select to_regclass('public.glance_guesses')::text as t`)).toEqual({ t: "glance_guesses" });
  });

  it("still lets a member delete their account, and an admin who made the old link", async () => {
    expect((await afterDeleting(db, people.ravi, async () => null)).outcome).toBe("ran");
    expect((await afterDeleting(db, people.admin, async () => null, makeRole(people.mira, "admin"))).outcome).toBe("ran");
  });

  it("still refuses to delete the last admin", async () => {
    expect((await afterDeleting(db, people.admin, async () => null)).outcome).toBe("P4030");
  });

  it("is safe to run twice", async () => {
    await db.exec(removalUp());
    expect(await listed(db, oldLinks.batch)).toHaveLength(3);
  });
});
