import type { PGlite } from "@electric-sql/pglite";
import { openChainDb, readSupabase } from "./definer-chain-fixture";

// A database built from the real migrations up to the one that removes the batch captain role, seeded the way the live
// database looked before it: two batch captains, an admin who also holds a captain seat, two uploaders, a plain vouched
// member and a pending one, held and clear photographs in the captains' batches, a tag and its notice. `migrated`
// applies the removal on top, so the captains become former captains and every test sees the real functions.
export const removeCaptainsName = "20261219120000_remove_batch_captains";
export const removeCaptainsUp = () => readSupabase(`migrations/${removeCaptainsName}.sql`);
export const removeCaptainsDown = () => readSupabase(`rollbacks/${removeCaptainsName}.down.sql`);

const id = (n: number) => `00000000-0000-4000-8000-0000000004${String(n).padStart(2, "0")}`;
export const people = {
  captainA: id(1),
  captainB: id(2),
  admin: id(3),
  uploader: id(4),
  uploaderOf1998: id(5),
  member: id(6),
  pending: id(7),
};
export const shots = {
  heldInA: id(21),
  clearInA: id(22),
  heldInB: id(23),
  clearInB: id(24),
  heldByYear: id(25),
  ownHeld: id(26),
  spare: id(27),
};
export const batchOf = { captainA: 1998, captainB: 2004, admin: 1980 };

// The functions the removal drops, and the earlier signature of the read rule it replaces.
export const droppedFunctions = ["appoint_captain", "captain_review_enabled", "can_moderate_photo"] as const;
export const oldReadRule = "public.can_read_photo(uuid,integer,integer,public.moderation_status,timestamp with time zone)";

const users = [
  [people.captainA, "Asha", "1001", 1998, "vouched", "captain"],
  [people.captainB, "Bala", "1002", 2004, "vouched", "captain"],
  [people.admin, "Admin", "1003", 1980, "vouched", "admin"],
  [people.uploader, "Chitra", "1004", 2001, "vouched", "alumnus"],
  [people.uploaderOf1998, "Dev", "1005", 1998, "vouched", "alumnus"],
  [people.member, "Esha", "1006", 2010, "vouched", "alumnus"],
  [people.pending, "Farid", "1007", 2012, "pending", "alumnus"],
] as const;

const photos = [
  [shots.heldInA, people.uploader, 1998, "quarantined"],
  [shots.clearInA, people.uploader, 1998, "clear"],
  [shots.heldInB, people.uploader, 2004, "pending"],
  [shots.clearInB, people.uploader, 2004, "clear"],
  [shots.heldByYear, people.uploaderOf1998, null, "quarantined"],
  [shots.ownHeld, people.captainA, 1998, "quarantined"],
] as const;

async function seed(db: PGlite) {
  for (const [who, name, number, passout, status, role] of users) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [who, `${name.toLowerCase()}@example.test`]);
    await db.query(
      `insert into public.profiles (id, username, school_number, joining_year, passout_year, status, role)
       values ($1, $2, $3, $4::int - 7, $4::int, $5, $6)`,
      [who, name, number, passout, status, role],
    );
  }
  await db.query(
    `insert into public.batch_captains (passout_year, profile_id, appointed_by, created_at)
     values ($1, $2, $4, '2020-01-01T00:00:00Z'), ($3, $5, $4, '2020-01-01T00:00:00Z'), ($6, $4, $4, '2020-01-01T00:00:00Z')`,
    [batchOf.captainA, people.captainA, batchOf.captainB, people.admin, people.captainB, batchOf.admin],
  );
  for (const [photo, uploader, batch, status] of photos) {
    await db.query(
      `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, moderation_status, created_at)
       values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3, $4, '2024-01-01T00:00:00Z')`,
      [photo, uploader, batch, status],
    );
  }
  await db.query(`insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '1006', $2)`, [
    shots.clearInA,
    people.uploader,
  ]);
  await db.exec(`update public.app_flags set enabled = true where key = 'vouching'`);
}

export async function openCaptainWorld(options: { migrated: boolean }) {
  const db = await openChainDb({ before: removeCaptainsName });
  await seed(db);
  if (options.migrated) await db.exec(removeCaptainsUp());
  return db;
}

// One statement as one signed-in member, in its own transaction, rolled back when it fails.
export async function asMember<T extends Record<string, unknown>>(db: PGlite, who: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who]);
    await db.exec("set local role authenticated");
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

// One statement as the server's own client (the service role; the tag route and the family link routes use it).
export async function asService<T extends Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec("set local role service_role");
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

export const idsOf = async (db: PGlite, who: string, sql: string, params: unknown[] = []) =>
  (await asMember<{ id: string }>(db, who, sql, params)).rows.map((row) => row.id).sort();

export const statusOf = async (db: PGlite, photo: string) =>
  (await db.query<{ s: string; d: string | null }>(`select moderation_status::text as s, deleted_at::text as d from public.photos where id = $1`, [photo])).rows[0];

export type Census = { profiles: { id: string; role: string; status: string }[]; photos: unknown; tags: number; notices: number };

// Everything a migration must leave as it was: who has which role, every photograph, tag and notice.
export const census = async (db: PGlite) =>
  (
    await db.query<Census>(`select
      (select json_agg(json_build_object('id', id, 'role', role, 'status', status) order by id) from public.profiles) as profiles,
      (select json_agg(json_build_object('id', id, 'm', moderation_status, 'd', deleted_at, 'b', batch_year) order by id) from public.photos) as photos,
      (select count(*)::int from public.photo_tags) as tags,
      (select count(*)::int from public.notifications) as notices`)
  ).rows[0] as Census;
