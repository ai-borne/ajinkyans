import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ids, openModerationDb } from "./moderation-fixture";
import { CHECK, migration, originalKeyRules, rollback } from "./photo-thumbnails-fixture";

// The backfill saves, for each photograph that has the lossless display file, one update like this one:
// the thumbnail key, the master's size and the new display key, together. These tests run that update, and the
// rollback after it, against the real migration on top of every earlier one.
const BACKFILL_UPDATE = `
  update photos
     set thumb_key = 'photos/' || id::text || '/thumb.jpg',
         width = 4096,
         height = 3072,
         display_key = 'photos/' || id::text || '/display.jpg'
   where id = $1
`;

type Row = { id: string; display_key: string; master_key: string; thumb_key?: string | null };

const jpegDisplay = (id: string) => `photos/${id}/display.jpg`;
const webpDisplay = (id: string) => `photos/${id}/display.webp`;

let db: PGlite;
let legacyRows: Row[];

async function migrated(): Promise<PGlite> {
  const copy = await openModerationDb();
  await copy.exec(originalKeyRules);
  await copy.exec(migration);
  return copy;
}

async function rows(target: PGlite): Promise<Row[]> {
  return (await target.query<Row>(`select id, display_key, master_key from photos order by id`)).rows;
}

async function refusedBy(run: () => Promise<unknown>, constraint: string) {
  const error = await run().catch((caught: unknown) => caught);
  expect(error).toMatchObject({ code: CHECK });
  expect(String((error as Error).message)).toContain(constraint);
}

// A new photograph with a JPEG display file: refused only while the strict rule is in force.
async function insertJpegDisplayPhoto(target: PGlite, id: string) {
  return target.query(`insert into photos (id, uploader_id, display_key, master_key, created_at) values ($1, $2, $3, $4, now())`, [
    id,
    ids.uploaderA,
    jpegDisplay(id),
    `photos/${id}/master.webp`,
  ]);
}

beforeAll(async () => {
  db = await migrated();
  legacyRows = await rows(db);
});

afterAll(async () => {
  await db?.close();
});

describe("regenerating the display file of the photographs that already exist", () => {
  it("starts from photographs that all have the lossless display file, as the 15 saved ones do", () => {
    expect(legacyRows.length).toBeGreaterThan(3);
    for (const row of legacyRows) expect(row.display_key).toBe(webpDisplay(row.id));
  });

  it("accepts the backfill's update for every one of them, and changes nothing but the four columns", async () => {
    const copy = await migrated();
    for (const row of legacyRows) await copy.query(BACKFILL_UPDATE, [row.id]);
    const after = await copy.query<Row & { width: number; height: number }>(
      `select id, display_key, master_key, thumb_key, width, height from photos order by id`,
    );
    expect(after.rows).toHaveLength(legacyRows.length);
    for (const row of after.rows) {
      expect(row).toMatchObject({
        display_key: jpegDisplay(row.id),
        master_key: `photos/${row.id}/master.webp`,
        thumb_key: `photos/${row.id}/thumb.jpg`,
        width: 4096,
        height: 3072,
      });
    }
    await copy.close();
  });

  it("can run the same update twice, so a repeated backfill is harmless", async () => {
    const copy = await migrated();
    const id = legacyRows[0]!.id;
    await copy.query(BACKFILL_UPDATE, [id]);
    await expect(copy.query(BACKFILL_UPDATE, [id])).resolves.toBeDefined();
    await copy.close();
  });

  it("accepts the display file only for the photograph it belongs to, and nothing else", async () => {
    const [first, second] = legacyRows as [Row, Row];
    for (const display of [jpegDisplay(second.id), `photos/${first.id}/display.png`, `photos/${first.id}/../x/display.jpg`]) {
      await refusedBy(() => db.query(`update photos set display_key = $2 where id = $1`, [first.id, display]), "photos_display_key");
    }
    expect((await rows(db)).find((row) => row.id === first.id)?.display_key).toBe(webpDisplay(first.id));
  });

  it("refuses the whole update when the thumbnail key is wrong, so the display key is not changed either", async () => {
    const id = legacyRows[0]!.id;
    await refusedBy(
      () =>
        db.query(
          `update photos set thumb_key = $2, width = 4096, height = 3072, display_key = $3 where id = $1`,
          [id, `photos/${legacyRows[1]!.id}/thumb.jpg`, jpegDisplay(id)],
        ),
      "photos_thumb_key",
    );
    expect((await rows(db)).find((row) => row.id === id)?.display_key).toBe(webpDisplay(id));
  });

  it("lets a photograph be pointed back at its lossless file, which is how a regenerated one is undone", async () => {
    const copy = await migrated();
    const id = legacyRows[0]!.id;
    await copy.query(BACKFILL_UPDATE, [id]);
    await copy.query(`update photos set display_key = $2 where id = $1`, [id, webpDisplay(id)]);
    expect((await rows(copy)).find((row) => row.id === id)?.display_key).toBe(webpDisplay(id));
    await copy.close();
  });
});

describe("rolling the migration back after the display files were regenerated", () => {
  it("still runs, keeps every photograph pointing at its regenerated file, and keeps the rule that allows it", async () => {
    const copy = await migrated();
    for (const row of legacyRows) await copy.query(BACKFILL_UPDATE, [row.id]);
    await expect(copy.exec(rollback)).resolves.toBeDefined();
    const after = await rows(copy);
    expect(after).toHaveLength(legacyRows.length);
    for (const row of after) expect(row.display_key).toBe(jpegDisplay(row.id));
    await expect(insertJpegDisplayPhoto(copy, "00000000-0000-4000-8000-0000000f0001")).resolves.toBeDefined();
    await copy.close();
  });

  it("keeps the wider rule when even one photograph was regenerated, and leaves the others valid", async () => {
    const copy = await migrated();
    await copy.query(BACKFILL_UPDATE, [legacyRows[0]!.id]);
    await expect(copy.exec(rollback)).resolves.toBeDefined();
    const after = await rows(copy);
    expect(after.find((row) => row.id === legacyRows[0]!.id)?.display_key).toBe(jpegDisplay(legacyRows[0]!.id));
    for (const row of after.filter((candidate) => candidate.id !== legacyRows[0]!.id)) {
      expect(row.display_key).toBe(webpDisplay(row.id));
    }
    await copy.close();
  });

  it("restores the strict rule once every photograph has been pointed back at its lossless file", async () => {
    const copy = await migrated();
    for (const row of legacyRows) {
      await copy.query(BACKFILL_UPDATE, [row.id]);
      await copy.query(`update photos set display_key = $2 where id = $1`, [row.id, webpDisplay(row.id)]);
    }
    await copy.exec(rollback);
    for (const row of await rows(copy)) expect(row.display_key).toBe(webpDisplay(row.id));
    await refusedBy(() => insertJpegDisplayPhoto(copy, "00000000-0000-4000-8000-0000000f0002"), "photos_display_key");
    await copy.close();
  });

  it("can be run twice after a regeneration, and the migration can then be applied again", async () => {
    const copy = await migrated();
    await copy.query(BACKFILL_UPDATE, [legacyRows[0]!.id]);
    await copy.exec(rollback);
    await expect(copy.exec(rollback)).resolves.toBeDefined();
    await expect(copy.exec(migration)).resolves.toBeDefined();
    await copy.close();
  });
});

describe("what the database must keep after a regeneration", () => {
  it("leaves the master rule as strict as before", async () => {
    const id = legacyRows[0]!.id;
    await refusedBy(() => db.query(`update photos set master_key = $2 where id = $1`, [id, `photos/${id}/master.jpg`]), "photos_master_key");
  });
});
