import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_PLATFORM_ROLES } from "./supabase-defaults";

const folder = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const migration = readFileSync(join(folder, "migrations/20261218180000_photo_versions.sql"), "utf8");
const rollback = readFileSync(join(folder, "rollbacks/20261218180000_photo_versions.down.sql"), "utf8");

const id = (n: number) => `00000000-0000-4000-8000-0000000f${String(n).padStart(4, "0")}`;
const DENIED = "42501";

// A small copy of the photographs table with column-level grants for members. The real database also gives the
// authenticated role table-wide update (Supabase's default), which one test below adds, so the version is shown to be
// safe either way: the trigger, not a grant, is what stops a member setting it.
const schema = `
  ${SUPABASE_PLATFORM_ROLES}
  create table photos (
    id uuid primary key,
    display_key text not null,
    master_key text not null,
    moderation_status text not null default 'clear',
    deleted_at timestamptz,
    deleted_by uuid,
    created_at timestamptz not null default now()
  );
  -- Column grants only, to start with: Supabase's table-wide default is taken away here, and added back by one test.
  revoke all on photos from anon, authenticated;
  grant usage on schema public to authenticated, service_role;
  grant select (id, display_key, master_key, deleted_at, deleted_by, created_at) on photos to authenticated;
  grant update (deleted_at, deleted_by) on photos to authenticated;
  grant select, insert, update on photos to service_role;
`;

let db: PGlite;

async function insert(n: number) {
  await db.query(`insert into photos (id, display_key, master_key) values ($1, $2, $3)`, [
    id(n),
    `photos/${id(n)}/display.jpg`,
    `photos/${id(n)}/master.webp`,
  ]);
}

async function stamp(n: number): Promise<string> {
  const result = await db.query<{ stamp: string }>(`select updated_at::text as stamp from photos where id = $1`, [id(n)]);
  return result.rows[0]!.stamp;
}

async function asRole<T extends Record<string, unknown>>(role: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(schema);
  await insert(1);
  await insert(2);
  await db.exec(migration);
});

afterAll(async () => {
  await db?.close();
});

describe("the version migration on photographs that already exist", () => {
  it("gives every existing photograph a version and changes nothing else about it", async () => {
    const rows = await db.query<{ updated_at: string | null; display_key: string }>(
      `select updated_at::text, display_key from photos order by id`,
    );
    expect(rows.rows).toHaveLength(2);
    for (const row of rows.rows) {
      expect(row.updated_at).not.toBeNull();
      expect(row.display_key).toMatch(/\/display\.jpg$/);
    }
  });

  it("only adds: it deletes, truncates and rewrites nothing, and leaves every access rule alone", () => {
    const sql = migration.replace(/--.*$/gm, "").toLowerCase();
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|drop\s+column|update\s+photos)\b/);
    expect(sql).not.toMatch(/search_photos|glance_photos|held_photos|can_read_photo|policy|row level security|revoke/);
    expect(sql).toMatch(/add column if not exists updated_at timestamptz not null default now\(\)/);
  });

  it("can be applied twice, so a repeated apply is harmless", async () => {
    const before = await stamp(1);
    await expect(db.exec(migration)).resolves.toBeDefined();
    expect(await stamp(1)).toBe(before);
  });
});

describe("a photograph's version", () => {
  it("is set when a photograph is saved", async () => {
    await insert(3);
    expect(await stamp(3)).toBeTruthy();
  });

  it("moves forward on every update of the row, even one that sets the same values again", async () => {
    await insert(4);
    const first = await stamp(4);
    await db.query(`update photos set display_key = display_key where id = $1`, [id(4)]);
    const second = await stamp(4);
    expect(new Date(second).getTime() * 1000).toBeGreaterThanOrEqual(new Date(first).getTime() * 1000);
    expect(second > first).toBe(true);
  });

  it("is different after each of several updates in one transaction", async () => {
    await insert(5);
    const seen = [await stamp(5)];
    await db.exec("begin");
    for (let step = 0; step < 3; step++) {
      await db.query(`update photos set display_key = display_key where id = $1`, [id(5)]);
      seen.push((await db.query<{ stamp: string }>(`select updated_at::text as stamp from photos where id = $1`, [id(5)])).rows[0]!.stamp);
    }
    await db.exec("commit");
    expect(new Set(seen).size).toBe(seen.length);
    expect([...seen].sort()).toEqual(seen);
  });

  it("cannot be set back or forward by whoever writes the row", async () => {
    await insert(6);
    const before = await stamp(6);
    await db.query(`update photos set updated_at = '2001-01-01T00:00:00Z' where id = $1`, [id(6)]);
    expect((await stamp(6)) > before).toBe(true);
    await db.query(`update photos set updated_at = '2999-01-01T00:00:00Z' where id = $1`, [id(6)]);
    expect((await stamp(6)).startsWith("2999")).toBe(false);
  });

  it("never goes backwards even if the stored time is ahead of the clock", async () => {
    await insert(7);
    await db.exec(`alter table photos disable trigger photos_touch_updated_at`);
    await db.query(`update photos set updated_at = '2999-01-01T00:00:00Z' where id = $1`, [id(7)]);
    await db.exec(`alter table photos enable trigger photos_touch_updated_at`);
    await db.query(`update photos set display_key = display_key where id = $1`, [id(7)]);
    expect((await stamp(7)) > "2999-01-01").toBe(true);
  });
});

describe("who may read and write the version", () => {
  it("lets a signed-in member read it, so the image route and the archive can build the address", async () => {
    const result = await asRole<{ updated_at: string }>("authenticated", `select id, updated_at from photos where id = $1`, [id(1)]);
    expect(result.rows[0]?.updated_at).toBeTruthy();
  });

  it("is not writable by a member who only has column grants", async () => {
    await expect(asRole("authenticated", `update photos set updated_at = now() where id = $1`, [id(1)])).rejects.toMatchObject({
      code: DENIED,
    });
  });

  it("is still bumped when a member's own allowed update changes the row", async () => {
    await insert(8);
    const before = await stamp(8);
    await asRole("authenticated", `update photos set deleted_at = now() where id = $1`, [id(8)]);
    expect((await stamp(8)) > before).toBe(true);
  });

  it("cannot be set by a member who has table-wide update rights either, because the trigger overwrites it", async () => {
    await insert(10);
    const before = await stamp(10);
    await db.exec(`grant update on photos to authenticated`);
    await asRole("authenticated", `update photos set updated_at = '2001-01-01T00:00:00Z' where id = $1`, [id(10)]);
    expect((await stamp(10)) > before).toBe(true);
    await asRole("authenticated", `update photos set updated_at = '2999-01-01T00:00:00Z' where id = $1`, [id(10)]);
    expect((await stamp(10)).startsWith("2999")).toBe(false);
  });

  it("is bumped for the service role, which the backfill uses", async () => {
    await insert(9);
    const before = await stamp(9);
    await asRole("service_role", `update photos set display_key = display_key where id = $1`, [id(9)]);
    expect((await stamp(9)) > before).toBe(true);
  });
});

describe("undoing the version migration", () => {
  it("removes the column and the trigger and keeps every photograph", async () => {
    const copy = new PGlite();
    await copy.exec(schema);
    await copy.query(`insert into photos (id, display_key, master_key) values ($1, 'photos/a/display.jpg', 'photos/a/master.webp')`, [id(1)]);
    await copy.exec(migration);
    await copy.exec(rollback);
    const columns = await copy.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'photos'`);
    expect(columns.rows.map((row) => row.column_name)).not.toContain("updated_at");
    const triggers = await copy.query(`select 1 from pg_trigger where tgname = 'photos_touch_updated_at'`);
    expect(triggers.rows).toHaveLength(0);
    const functions = await copy.query(`select 1 from pg_proc where proname = 'touch_photo_updated_at'`);
    expect(functions.rows).toHaveLength(0);
    expect((await copy.query(`select 1 from photos`)).rows).toHaveLength(1);
    await expect(copy.exec(rollback)).resolves.toBeDefined();
    await copy.close();
  });

  it("is not a migration, so the migrations folder never applies it", () => {
    expect(rollback).toMatch(/^-- Undo 20261218180000_photo_versions\.sql\. Not a migration/);
  });
});
