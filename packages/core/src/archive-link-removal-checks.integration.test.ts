import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { endOldLinks, openRemovalWorld, removalDown, removalPost, removalPre, removalUp } from "./archive-link-removal-fixture";

type Row = { n: number; check: string; ok: boolean | null; detail: string };
const run = async (db: PGlite, sql: string) => (await db.query<Row>(sql)).rows;
const failed = (rows: Row[]) => rows.filter((row) => row.ok === false).map((row) => row.n);
const kept = (rows: Row[]) => rows.find((row) => row.check.startsWith("KEEP"))?.detail;

// Constraints, indexes and row rules on the table, which the shared catalogue does not list.
const shapeSql = `
  select json_build_object(
    'constraints', (select json_agg(conname || ' ' || pg_get_constraintdef(oid) order by conname) from pg_constraint
                    where conrelid = 'public.archive_glance'::regclass),
    'columns', (select json_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '')
                  order by column_name) from information_schema.columns where table_name = 'archive_glance'),
    'security', (select relrowsecurity::text || relforcerowsecurity::text from pg_class where oid = 'public.archive_glance'::regclass)
  ) as shape`;

// The triggers come back in the order they were made, so they are compared sorted.
const sorted = async (db: PGlite) => {
  const all = (await catalogue(db)) as { triggers: string[] };
  return { ...all, triggers: [...all.triggers].sort() };
};

let db: PGlite;
beforeAll(async () => {
  db = await openRemovalWorld({ migrated: false, live: true });
}, 120_000);
afterAll(async () => {
  await db.close();
});

describe("the checks around the removal", () => {
  it("stops the pre-check while the whole-archive link or an old share link is still live", async () => {
    expect(failed(await run(db, removalPre()))).toEqual([2, 3]);
  });

  it("passes the pre-check once every old link has ended, passes the post-check, and keeps the same rows", async () => {
    await endOldLinks(db);
    const before = await run(db, removalPre());
    expect(failed(before)).toEqual([]);
    const live = await sorted(db);
    const shape = (await db.query(shapeSql)).rows;
    await db.exec(removalUp());
    const after = await run(db, removalPost());
    expect(failed(after)).toEqual([]);
    expect(kept(after)).toBe(kept(before));

    await db.exec(removalDown());
    expect(await sorted(db)).toEqual(live);
    expect((await db.query(shapeSql)).rows).toEqual(shape);
    expect(failed(await run(db, removalPre()))).toEqual([]);
    await db.exec(removalDown());
    expect(await sorted(db)).toEqual(live);
  });
});
