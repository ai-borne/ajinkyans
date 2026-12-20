import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { decideModeration, type NoulScores } from "./moderation";
import { SUPABASE_PLATFORM_ROLES } from "./supabase-defaults";

const migration = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations/20261209120000_moderation.sql"),
  "utf8",
);

export const ids = {
  uploaderA: "00000000-0000-4000-8000-000000000011",
  uploaderB: "00000000-0000-4000-8000-000000000012",
  uploaderC: "00000000-0000-4000-8000-000000000013",
  bystander: "00000000-0000-4000-8000-000000000014",
  admin: "00000000-0000-4000-8000-000000000016",
  legacy: "00000000-0000-4000-8000-0000000000a1",
  clearShot: "00000000-0000-4000-8000-0000000000a2",
  undated: "00000000-0000-4000-8000-0000000000a3",
  highShot: "00000000-0000-4000-8000-0000000000b1",
  errorShot: "00000000-0000-4000-8000-0000000000b2",
  uploaderYear: "00000000-0000-4000-8000-0000000000c1",
  deletedHeld: "00000000-0000-4000-8000-0000000000d1",
};

const schema = `
  ${SUPABASE_PLATFORM_ROLES}
  create schema if not exists auth;
  create function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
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
    school_number text not null unique,
    passout_year integer not null,
    status text not null,
    role text not null
  );
  create function is_vouched() returns boolean
  language sql stable security definer set search_path = public as $$
    select exists (
      select 1 from profiles where id = auth.uid() and status = 'vouched'
    );
  $$;
  create function is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
    select exists (
      select 1 from profiles
      where id = auth.uid() and status = 'vouched' and role = 'admin'
    );
  $$;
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
    deleted_by uuid,
    created_at timestamptz not null
  );
  create table photo_tags (
    id uuid primary key,
    photo_id uuid not null references photos (id),
    school_number text not null
  );
  -- Empty on purpose: the historical moderation migration's function bodies name this table, so it must exist for them
  -- to compile. Nobody holds a seat. Former captains are tested on the real migrations (former-captain-fixture.ts).
  create table batch_captains (
    passout_year integer primary key,
    profile_id uuid not null references profiles (id),
    appointed_by uuid not null references profiles (id)
  );
  alter table batch_captains enable row level security;
  alter table batch_captains force row level security;
  create policy batch_captains_select on batch_captains
  for select to authenticated
  using (is_vouched());
  grant usage on schema public, auth to authenticated;
  grant execute on function auth.uid() to authenticated;
  grant execute on function is_vouched() to authenticated;
  grant execute on function is_admin() to authenticated;
  grant select on profiles to authenticated;
  grant select on photo_tags to authenticated;
  grant select on batch_captains to authenticated;
`;

type PhotoSeed = {
  id: string;
  uploader: string;
  captureOn: string | null;
  batch: number | null;
  createdAt: string;
};

async function insertPhoto(db: PGlite, photo: PhotoSeed) {
  const year = photo.captureOn == null ? null : Number(photo.captureOn.slice(0, 4));
  await db.query(
    `insert into photos (
      id, uploader_id, display_key, master_key, capture_year, decade, batch_year,
      house, occasion, occasion_note, capture_on, created_at
    ) values (
      $1, $2, $3, $4, $5, $6, $7, 'karve', 'sports', 'Final match', $8::date, $9::timestamptz
    )`,
    [
      photo.id,
      photo.uploader,
      `photos/${photo.id}/display.webp`,
      `photos/${photo.id}/master.webp`,
      year,
      year == null ? null : Math.floor(year / 10) * 10,
      photo.batch,
      photo.captureOn,
      photo.createdAt,
    ],
  );
}

export async function applyScore(db: PGlite, id: string, load: () => Promise<NoulScores | null>) {
  const status = await decideModeration(load);
  await db.query(`update photos set moderation_status = $1 where id = $2 and moderation_status = 'pending'`, [
    status,
    id,
  ]);
}

export async function openModerationDb() {
  const db = new PGlite();
  await db.exec(schema);
  await db.query(
    `insert into profiles (id, username, school_number, passout_year, status, role) values
      ($1, 'Asha', '1001', 2001, 'vouched', 'alumnus'),
      ($2, 'Bev', '1002', 2004, 'vouched', 'alumnus'),
      ($3, 'Cara', '1003', 1998, 'vouched', 'alumnus'),
      ($4, 'Dev', '1004', 2010, 'vouched', 'alumnus'),
      ($5, 'Admin', '1006', 1980, 'vouched', 'admin')`,
    [ids.uploaderA, ids.uploaderB, ids.uploaderC, ids.bystander, ids.admin],
  );
  await insertPhoto(db, {
    id: ids.legacy,
    uploader: ids.uploaderA,
    captureOn: "1990-01-01",
    batch: 2001,
    createdAt: "2020-01-01T00:00:00Z",
  });
  await db.exec(migration);
  await db.exec(`grant select, insert, update on photos to authenticated`);
  const pending: PhotoSeed[] = [
    { id: ids.clearShot, uploader: ids.uploaderA, captureOn: "1998-06-21", batch: 2001, createdAt: "2021-01-01T00:00:00Z" },
    { id: ids.undated, uploader: ids.uploaderA, captureOn: null, batch: 2001, createdAt: "2019-01-01T00:00:00Z" },
    { id: ids.highShot, uploader: ids.uploaderA, captureOn: "1999-01-01", batch: 1998, createdAt: "2022-01-01T00:00:00Z" },
    { id: ids.errorShot, uploader: ids.uploaderB, captureOn: "2001-03-03", batch: 2004, createdAt: "2023-01-01T00:00:00Z" },
    { id: ids.uploaderYear, uploader: ids.uploaderC, captureOn: "1995-05-05", batch: null, createdAt: "2024-01-01T00:00:00Z" },
    { id: ids.deletedHeld, uploader: ids.uploaderB, captureOn: "1997-07-07", batch: 1998, createdAt: "2024-02-01T00:00:00Z" },
  ];
  for (const photo of pending) await insertPhoto(db, photo);
  const calm = async () => ({ sexual: 0.1, nudity: 0.1, violence: 0.1 });
  await applyScore(db, ids.clearShot, calm);
  await applyScore(db, ids.undated, calm);
  await applyScore(db, ids.highShot, async () => ({ sexual: 0.91, nudity: 0.1, violence: 0.1 }));
  await applyScore(db, ids.errorShot, async () => {
    throw new Error("model down");
  });
  await applyScore(db, ids.uploaderYear, async () => ({ sexual: 0.1, nudity: 0.1, violence: 0.9 }));
  await applyScore(db, ids.deletedHeld, async () => ({ sexual: 0.9, nudity: 0.1, violence: 0.1 }));
  await applyScore(db, ids.legacy, async () => ({ sexual: 1, nudity: 1, violence: 1 }));
  await db.query(`update photos set deleted_at = '2024-06-01T00:00:00Z' where id = $1`, [ids.deletedHeld]);
  return db;
}

export async function asUser<T extends Record<string, unknown>>(db: PGlite, userId: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    await db.exec("set local role authenticated");
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
