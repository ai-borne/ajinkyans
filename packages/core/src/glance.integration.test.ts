import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX, PHOTO_PAGE_SIZE } from "./constants";
import { SUPABASE_PLATFORM_ROLES } from "./supabase-defaults";

const migrations = join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");
const glanceFile = readdirSync(migrations).find((name) => name.endsWith("_glance.sql"));
const migration = glanceFile ? readFileSync(join(migrations, glanceFile), "utf8") : "";

const uploader = "00000000-0000-4000-8000-0000000000a1";
const early = "00000000-0000-4000-8000-0000000000b1";
const late = "00000000-0000-4000-8000-0000000000b2";
const held = "00000000-0000-4000-8000-0000000000b3";
const removed = "00000000-0000-4000-8000-0000000000b4";
const hash = "ab".repeat(32);
const rotated = "cd".repeat(32);

const schema = `
  ${SUPABASE_PLATFORM_ROLES}
  grant usage on schema public to anon, authenticated, service_role;
  create type photo_house as enum (
    'nehru', 'shivaji', 'karve', 'rana_pratap', 'tilak', 'shastri', 'savitribai_phule'
  );
  create type occasion as enum (
    'passing_out', 'republic_day', 'independence_day', 'sports', 'ncc',
    'founders_day', 'reunion', 'mess', 'classroom', 'trek', 'other'
  );
  create type moderation_status as enum ('pending', 'clear', 'quarantined', 'rejected');
  create table profiles (
    id uuid primary key,
    username text not null,
    school_number text not null unique,
    passout_year integer not null
  );
  create table photos (
    id uuid primary key,
    uploader_id uuid not null references profiles (id),
    display_key text not null,
    master_key text not null,
    capture_year integer,
    capture_on date,
    decade integer,
    batch_year integer,
    house photo_house,
    occasion occasion,
    occasion_note text,
    moderation_status moderation_status not null,
    deleted_at timestamptz,
    created_at timestamptz not null
  );
  create table photo_tags (
    id uuid primary key,
    photo_id uuid not null references photos (id),
    school_number text not null
  );
`;

async function asRole(db: PGlite, role: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    const result = await db.query(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(schema);
  await db.exec("grant select on photos to anon");
  await db.exec(migration);
  await db.query(
    `insert into profiles (id, username, school_number, passout_year) values ($1, 'Asha', '1001', 1990)`,
    [uploader],
  );
  const photos = [
    [early, 1990, "1990-01-02", 1990, "clear", null],
    [late, 2004, "2004-06-01", 2004, "clear", null],
    [held, 1998, "1998-03-03", 1998, "quarantined", null],
    [removed, 2010, "2010-01-01", 2010, "clear", "2024-01-01T00:00:00Z"],
  ] as const;
  for (const [id, year, captureOn, batch, status, deletedAt] of photos) {
    await db.query(
      `insert into photos (
        id, uploader_id, display_key, master_key, capture_year, capture_on, decade, batch_year,
        house, occasion, occasion_note, moderation_status, deleted_at, created_at
      ) values (
        $1, $2, $3, $4, $5, $6::date, $7, $8, 'karve', 'sports', 'Final match', $9::moderation_status, $10::timestamptz, $11::timestamptz
      )`,
      [id, uploader, `photos/${id}/display.webp`, `photos/${id}/master.webp`, year, captureOn, Math.floor(year / 10) * 10, batch, status, deletedAt, "2024-01-01T00:00:00Z"],
    );
  }
  await db.query(`insert into archive_glance (id, token_hash, created_by) values (1, $1, $2)`, [hash, uploader]);
});

afterAll(async () => {
  await db?.close();
});

describe("glance query", () => {
  it("returns clear photographs from more than one batch year and hides a quarantined row", async () => {
    expect(migration).toContain(`least(coalesce(p_limit, ${PHOTO_PAGE_SIZE}), ${PHOTO_PAGE_MAX})`);
    const listed = await db.query<{ id: string; batch_year: number }>(
      `select id, batch_year from glance_photos($1)`,
      [hash],
    );
    expect(listed.rows.map((row) => row.id).sort()).toEqual([early, late].sort());
    expect(new Set(listed.rows.map((row) => row.batch_year))).toEqual(new Set([1990, 2004]));
    expect(listed.rows.map((row) => row.id)).not.toContain(held);
    expect(listed.rows.map((row) => row.id)).not.toContain(removed);
  });

  it("fails a rotated token and leaves anon without a grant on photos", async () => {
    await db.query(`update archive_glance set token_hash = $1, rotated_at = now() where id = 1`, [rotated]);
    const stale = await db.query<{ id: string }>(`select id from glance_photos($1)`, [hash]);
    const current = await db.query<{ id: string }>(`select id from glance_photos($1)`, [rotated]);
    expect(stale.rows).toEqual([]);
    expect(current.rows.map((row) => row.id).sort()).toEqual([early, late].sort());
    await expect(asRole(db, "anon", "select id from photos")).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, "anon", "select id from glance_photos($1)", [rotated])).rejects.toThrow(/permission denied/i);
    await db.query(`update archive_glance set token_hash = $1, rotated_at = null where id = 1`, [hash]);
  });
});
