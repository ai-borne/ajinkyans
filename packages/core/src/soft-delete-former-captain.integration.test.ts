import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asMember, openCaptainWorld, people, shots, statusOf } from "./former-captain-fixture";
import type { CoreClient } from "./queries";
import { removePhoto } from "./remove-photo";

// These were the captain cases of soft-delete.integration.test.ts until Phase 4. On the real migrations, a former batch
// captain removes nothing: not a clear or held photograph of their batch, not one whose uploader passed out in their year,
// not through remove_photo(), a direct update, or the app's own removePhoto(). An admin still removes any photograph.
let db: PGlite;

beforeAll(async () => {
  db = await openCaptainWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const remove = async (who: string, photo: string) =>
  (await asMember<{ r: string | null }>(db, who, `select public.remove_photo($1) as r`, [photo])).rows[0]?.r ?? null;
const direct = (who: string, photo: string) =>
  asMember(db, who, `update public.photos set deleted_at = now(), deleted_by = $2 where id = $1 returning id`, [photo, who]);
const restore = (photo: string) => db.query(`update public.photos set deleted_at = null, deleted_by = null where id = $1`, [photo]);

// The app's client, sending the call to the database as the signed-in member, the way the delete route does.
const client = (who: string) =>
  ({
    rpc: async (name: string, args: { p_photo_id: string }) => {
      if (name !== "remove_photo") throw new Error(`the app asked for ${name}`);
      return { data: await remove(who, args.p_photo_id), error: null };
    },
  }) as unknown as CoreClient;

describe("a former batch captain removing a photograph", () => {
  it("removes nothing of their batch through remove_photo: a clear one, a held one, or one by an uploader of their year", async () => {
    for (const shot of [shots.clearInA, shots.heldInA, shots.heldByYear]) {
      expect(await remove(people.captainA, shot)).toBeNull();
      expect((await statusOf(db, shot))?.d).toBeNull();
    }
  });

  it("removes nothing by a direct update either", async () => {
    expect((await direct(people.captainA, shots.clearInA)).rows).toEqual([]);
    expect((await statusOf(db, shots.clearInA))?.d).toBeNull();
  });

  it("is refused by the app's own removePhoto(), exactly like a vouched member", async () => {
    expect(await removePhoto(client(people.captainA), shots.clearInA)).toEqual({ ok: false, reason: "refused" });
    expect(await removePhoto(client(people.member), shots.clearInA)).toEqual({ ok: false, reason: "refused" });
    expect((await statusOf(db, shots.clearInA))?.d).toBeNull();
  });

  it("leaves an admin able to remove the same photograph", async () => {
    expect(await removePhoto(client(people.admin), shots.clearInA)).toEqual({ ok: true });
    expect((await statusOf(db, shots.clearInA))?.d).not.toBeNull();
    await restore(shots.clearInA);
  });
});
