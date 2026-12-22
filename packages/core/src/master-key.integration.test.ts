import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationNames, openChainDb, readSupabase } from "./definer-chain-fixture";
import { masterKeyDown, masterKeyName, masterKeyUp, newPhotoId, openMasterKeyWorld, otherPhotoId, uploadAnswer, uploadSql } from "./master-key-fixture";
import { legacyDisplayKey, legacyMasterKey, photoObjectKeys } from "./photo-keys";

// Every upload was refused after the stored original became a JPEG: the app saved photos/{id}/master.jpg, and the
// database's own rule still took only master.webp. These tests put the app's real file names through the real rules.
const REFUSED = "23514 photos_master_key";
const photographs = async (db: PGlite) =>
  (await db.query(`select id, master_key, display_key, updated_at from public.photos order by id`)).rows;

let before: PGlite;
let after: PGlite;
let savedBefore: unknown[];

beforeAll(async () => {
  [before, after] = await Promise.all([openMasterKeyWorld({ migrated: false }), openMasterKeyWorld({ migrated: false })]);
  savedBefore = await photographs(after);
  await after.exec(masterKeyUp());
  await after.exec(masterKeyUp());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after].map((db) => db?.close()));
});

describe("a member's upload, under the names the app gives its files", () => {
  it("was refused before this migration, whatever the photograph", async () => {
    expect(await uploadAnswer(before)).toBe(REFUSED);
  });

  it("is saved after it", async () => {
    expect(await uploadAnswer(after)).toBe("saved");
  });

  it("is saved with the older lossless names too, so the app that came before keeps working", async () => {
    const keys = { master: legacyMasterKey(newPhotoId), display: legacyDisplayKey(newPhotoId) };
    expect(await uploadAnswer(after, keys)).toBe("saved");
  });

  it("is still refused under any other name: another photograph's file, another type, or a path that climbs out", async () => {
    for (const master of [
      photoObjectKeys(otherPhotoId).master,
      legacyMasterKey(otherPhotoId),
      photoObjectKeys(newPhotoId).display,
      `photos/${newPhotoId}/master.png`,
      `photos/${newPhotoId}/master.jpg.html`,
      `photos/${newPhotoId}/../${otherPhotoId}/master.jpg`,
      `/photos/${newPhotoId}/master.jpg`,
      "",
    ]) {
      expect({ master, answer: await uploadAnswer(after, { master }) }).toEqual({ master, answer: REFUSED });
    }
  });
});

describe("the migration", () => {
  it("changes no photograph", async () => {
    expect(savedBefore.length).toBeGreaterThan(3);
    expect(await photographs(after)).toEqual(savedBefore);
  });

  it("swaps the rule in one statement, so there is no moment without it", () => {
    const statements = masterKeyUp().replace(/--.*$/gm, "").split(";").filter((part) => part.trim());
    expect(statements).toHaveLength(1);
  });
});

describe("the rollback", () => {
  it("puts the strict rule back while no JPEG master is saved, even run twice", async () => {
    const db = await openMasterKeyWorld({ migrated: true });
    await db.exec(masterKeyDown());
    await db.exec(masterKeyDown());
    expect(await uploadAnswer(db)).toBe(REFUSED);
    await db.exec(masterKeyUp());
    expect(await uploadAnswer(db)).toBe("saved");
    await db.close();
  });

  it("keeps the wider rule, and the photograph, once a JPEG master is saved", async () => {
    const db = await openMasterKeyWorld({ migrated: true });
    await db.exec(uploadSql());
    const saved = await photographs(db);
    await db.exec(masterKeyDown());
    expect(await photographs(db)).toEqual(saved);
    await db.query(`delete from public.photos where id = $1`, [newPhotoId]);
    expect(await uploadAnswer(db)).toBe("saved");
    await db.close();
  });
});

// The guard for later: whoever renames a file in photo-keys.ts, or tightens a rule in a new migration, fails here
// instead of on a member's phone.
describe("every migration so far", () => {
  it("accepts the file names the app uses", async () => {
    const latest = await openChainDb();
    const { rows } = await latest.query<{ name: string; rule: string }>(
      `select conname as name, pg_get_expr(conbin, conrelid) as rule from pg_constraint
       where conrelid = 'public.photos'::regclass and conname in ('photos_master_key', 'photos_display_key', 'photos_thumb_key')`,
    );
    expect(rows).toHaveLength(3);
    const keys = photoObjectKeys(newPhotoId);
    for (const { name, rule } of rows) {
      const { rows: verdicts } = await latest.query<{ ok: boolean }>(
        `select (${rule}) as ok from (select $1::uuid as id, $2::text as master_key, $3::text as display_key, $4::text as thumb_key) as sent`,
        [newPhotoId, keys.master, keys.display, keys.thumb],
      );
      expect({ name, ok: verdicts[0]?.ok }).toEqual({ name, ok: true });
    }
    await latest.close();
  }, 60_000);

  it("includes this one, with its checks and its undo", () => {
    expect(migrationNames()).toContain(masterKeyName);
    for (const file of [`checks/${masterKeyName}.pre.sql`, `checks/${masterKeyName}.post.sql`, `rollbacks/${masterKeyName}.down.sql`]) {
      expect(readSupabase(file).length).toBeGreaterThan(0);
    }
  });
});
