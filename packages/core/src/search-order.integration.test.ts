import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX, PHOTO_PAGE_SIZE } from "./constants";
import { comparePhotographs, type PhotographOrder } from "./photograph-order";
import { SUPABASE_PLATFORM_ROLES } from "./supabase-defaults";

const migration = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations/20261208180000_capture_order.sql"),
  "utf8",
);

type StoredPhoto = PhotographOrder & { deleted?: boolean };

const uploader = "00000000-0000-4000-8000-000000000001";
const ada = "00000000-0000-4000-8000-000000000002";

const rows: StoredPhoto[] = [
  { id: "00000000-0000-4000-8000-00000000000b", capture_on: "1998-06-21", created_at: "2024-05-01T00:00:00Z" },
  { id: "00000000-0000-4000-8000-00000000000a", capture_on: "1998-06-21", created_at: "2020-01-01T00:00:00Z" },
  { id: "00000000-0000-4000-8000-00000000000d", capture_on: "1999-01-01", created_at: "2022-02-02T00:00:00Z" },
  { id: "00000000-0000-4000-8000-00000000000e", capture_on: "1999-01-01", created_at: "2022-02-02T00:00:00Z" },
  { id: "00000000-0000-4000-8000-00000000000c", capture_on: "2001-03-03", created_at: "2019-01-01T00:00:00Z" },
  { id: "00000000-0000-4000-8000-00000000000f", capture_on: null, created_at: "2010-01-01T00:00:00Z" },
  { id: "00000000-0000-4000-8000-000000000099", capture_on: "1990-01-01", created_at: "2018-01-01T00:00:00Z", deleted: true },
];

describe("search_photos order", () => {
  it("places an undated photograph after dated ones and follows the capture-date cursor", async () => {
    expect(migration).toContain(`least(coalesce(p_limit, ${PHOTO_PAGE_SIZE}), ${PHOTO_PAGE_MAX})`);
    expect(migration).toContain("order by p.capture_on asc nulls last, p.created_at asc, p.id asc");
    const db = new PGlite();
    await db.exec(`
      ${SUPABASE_PLATFORM_ROLES}
      create type photo_house as enum (
        'nehru', 'shivaji', 'karve', 'rana_pratap', 'tilak', 'shastri', 'savitribai_phule'
      );
      create type occasion as enum (
        'passing_out', 'republic_day', 'independence_day', 'sports', 'ncc',
        'founders_day', 'reunion', 'mess', 'classroom', 'trek', 'other'
      );
      create table profiles (
        id uuid primary key,
        username text not null,
        school_number text not null unique
      );
      create table photos (
        id uuid primary key,
        uploader_id uuid not null references profiles (id),
        display_key text not null,
        master_key text not null,
        capture_year integer,
        decade integer,
        batch_year integer,
        house photo_house,
        occasion occasion,
        occasion_note text,
        capture_on date,
        deleted_at timestamptz,
        created_at timestamptz not null
      );
      create table photo_tags (
        id uuid primary key,
        photo_id uuid not null references photos (id),
        school_number text not null
      );
    `);
    await db.exec(migration);
    await db.query(
      `insert into profiles (id, username, school_number) values ($1, 'Uploader', '1001'), ($2, 'Ada', '1204')`,
      [uploader, ada],
    );

    for (const row of rows) {
      const year = row.capture_on == null ? null : Number(row.capture_on.slice(0, 4));
      await db.query(
        `insert into photos (
          id, uploader_id, display_key, master_key, capture_year, decade, batch_year,
          house, occasion, occasion_note, capture_on, deleted_at, created_at
        ) values (
          $1, $2, $3, $4, $5, $6, 1998, 'karve', 'sports', 'Final match', $7::date, $8::timestamptz, $9::timestamptz
        )`,
        [
          row.id,
          uploader,
          `photos/${row.id}/display.webp`,
          `photos/${row.id}/master.webp`,
          year,
          year == null ? null : Math.floor(year / 10) * 10,
          row.capture_on,
          row.deleted ? "2024-06-01T00:00:00Z" : null,
          row.created_at,
        ],
      );
    }

    const tagged = rows.find((row) => row.id.endsWith("a"));
    if (!tagged) throw new Error("missing tagged photograph");
    await db.query(`insert into photo_tags (id, photo_id, school_number) values ($1, $2, '1204'), ($3, $2, '9999')`, [
      "00000000-0000-4000-8000-0000000000a1",
      tagged.id,
      "00000000-0000-4000-8000-0000000000a2",
    ]);

    const visible = rows.filter((row) => !row.deleted);
    const expected = [...visible].sort(comparePhotographs);
    const listed = await db.query<{ id: string; tagged_usernames: string[] }>(`select * from search_photos()`);
    expect(listed.rows.map((row) => row.id)).toEqual(expected.map((row) => row.id));

    const dated = expected.find((row) => row.capture_on != null);
    const undated = expected.find((row) => row.capture_on == null);
    expect(dated).toBeTruthy();
    expect(undated).toBeTruthy();
    expect(listed.rows.findIndex((row) => row.id === undated?.id)).toBeGreaterThan(
      listed.rows.findIndex((row) => row.id === dated?.id),
    );

    const withName = listed.rows.find((row) => row.id === tagged.id);
    expect(withName?.tagged_usernames).toEqual(["Ada"]);

    const cursor = expected[1];
    if (!cursor) throw new Error("missing cursor");
    const page = await db.query<{ id: string }>(
      `select id from search_photos(
        p_cursor_capture_on := $1::date,
        p_cursor_created_at := $2::timestamptz,
        p_cursor_id := $3::uuid
      )`,
      [cursor.capture_on, cursor.created_at, cursor.id],
    );
    expect(page.rows.map((row) => row.id)).toEqual(expected.slice(2).map((row) => row.id));
    await db.close();
  });
});
