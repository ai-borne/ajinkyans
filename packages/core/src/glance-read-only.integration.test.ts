import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { glanceRightsSql, openReadOnlyWorld, readOnlyDown, readOnlyPost, readOnlyPre, readOnlyUp } from "./glance-read-only-fixture";
import { expiryPost } from "./share-link-expiry-fixture";
import { asService, glanceHash } from "./share-links-fixture";

// The whole-archive family link is read only for the server: it may read the row until the link ends, and nothing else.
// Supabase gives every new table's rights to the service role by default, so the fix revokes all and grants read back.
type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const keep = (rows: Row[]) => rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);
const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;
const rights = async (db: PGlite) => (await db.query<{ rights: string }>(glanceRightsSql)).rows[0]?.rights;

async function run(db: PGlite, sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

let before: PGlite;
let after: PGlite;
let undone: PGlite;

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openReadOnlyWorld({ migrated: false })));
  await after.exec(readOnlyUp());
  await after.exec(readOnlyUp());
  await undone.exec(readOnlyUp());
  await undone.exec(readOnlyDown());
  await undone.exec(readOnlyDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("on the database as it is live (Phase 11 applied, Supabase's default grants)", () => {
  it("the service role still holds remove, empty, reference, trigger and maintain on the whole-archive link", async () => {
    expect(await rights(before)).toBe("service_role=rdDxtm | ");
  });

  it("so Phase 11's post-check says not ok on row 6, and only there", async () => {
    expect(failing(await run(before, expiryPost()))).toEqual([6]);
  });
});

describe("the migration", () => {
  it("leaves the service role read only, and nobody else any right, even run twice", async () => {
    expect(await rights(after)).toBe("service_role=r | ");
  });

  it("lets Phase 11's post-check say ok to every row", async () => {
    expect(failing(await run(after, expiryPost()))).toEqual([]);
  });

  it("keeps the old link readable by the server until it ends", async () => {
    const { rows } = await asService<{ n: number }>(after, `select count(*)::int as n from public.archive_glance`);
    expect(rows).toEqual([{ n: 1 }]);
    const listed = await asService<{ id: string }>(after, `select id from public.glance_photos($1)`, [glanceHash]);
    expect(listed.rows.length).toBeGreaterThan(0);
  });

  it("refuses the server any change to it", async () => {
    for (const sql of [`delete from public.archive_glance`, `truncate public.archive_glance`, `update public.archive_glance set rotated_at = now()`]) {
      await expect(asService(after, sql)).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", async () => {
    const rows = await run(before, readOnlyPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(3);
    expect(failing(rows)).toEqual([]);
    expect(readOnlyPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("warns once the fix is applied: there is nothing left to take away", async () => {
    expect(failing(await run(after, readOnlyPre()))).toEqual([3]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once the fix is applied", async () => {
    const rows = await run(after, readOnlyPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(2);
    expect(failing(rows)).toEqual([]);
    expect(readOnlyPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the fix", async () => {
    expect(failing(await run(before, readOnlyPost()))).toEqual([1]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, readOnlyPost()))).toEqual(keep(await run(before, readOnlyPre())));
    expect(keep(await run(before, readOnlyPre())).join("\n")).toMatch(/archive_glance=1/);
  });
});

describe("the rollback", () => {
  it("gives back exactly the rights there were before, even run twice", async () => {
    expect(await rights(undone)).toBe(await rights(before));
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await run(undone, readOnlyPre()))).toEqual([]);
  });
});
