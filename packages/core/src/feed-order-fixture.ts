import type { PGlite } from "@electric-sql/pglite";
import { asMember, idsOf } from "./former-captain-fixture";
import { openChainDb, readSupabase } from "./definer-chain-fixture";

// Phase 5: a database built from the real migrations up to (not including) the one that orders the Feed newest posted
// first, seeded so that posted order and capture order disagree, two photographs share one posted time, and there are
// held, removed, undated, tagged and filtered photographs. `migrated` applies the Feed migration on top.
export const feedOrderName = "20261219140000_feed_newest_first";
export const feedOrderUp = () => readSupabase(`migrations/${feedOrderName}.sql`);
export const feedOrderDown = () => readSupabase(`rollbacks/${feedOrderName}.down.sql`);
export const feedPre = () => readSupabase(`checks/${feedOrderName}.pre.sql`);
export const feedPost = () => readSupabase(`checks/${feedOrderName}.post.sql`);

const id = (n: number) => `00000000-0000-4000-8000-0000000005${String(n).padStart(2, "0")}`;
export const people = { admin: id(1), uploader: id(2), member: id(3), pending: id(4), tagged: id(5) };

type Seed = {
  id: string;
  uploader: string;
  posted: string;
  captureOn: string | null;
  batch: number | null;
  house: string | null;
  occasion: string | null;
  status: "clear" | "pending" | "quarantined";
  removed?: boolean;
};

// Ids are spread so that id order is not posted order; the last two share one posted time.
export const seeds: Seed[] = [
  { id: id(31), uploader: people.uploader, posted: "2024-01-05T00:00:00Z", captureOn: "1965-01-01", batch: 1998, house: "karve", occasion: "sports", status: "clear" },
  { id: id(22), uploader: people.member, posted: "2024-03-01T00:00:00Z", captureOn: "2001-06-21", batch: 2004, house: "tilak", occasion: "reunion", status: "clear" },
  { id: id(40), uploader: people.uploader, posted: "2024-02-01T00:00:00Z", captureOn: null, batch: 1998, house: "karve", occasion: "mess", status: "clear" },
  { id: id(25), uploader: people.uploader, posted: "2024-04-01T00:00:00Z", captureOn: "1990-01-01", batch: 1998, house: null, occasion: null, status: "quarantined" },
  { id: id(36), uploader: people.member, posted: "2024-05-01T00:00:00Z", captureOn: "1975-01-01", batch: 1980, house: "nehru", occasion: "sports", status: "clear", removed: true },
  { id: id(27), uploader: people.admin, posted: "2024-06-01T00:00:00Z", captureOn: "1999-09-09", batch: 1998, house: "karve", occasion: "trek", status: "clear" },
  { id: id(33), uploader: people.admin, posted: "2024-06-01T00:00:00Z", captureOn: "1981-01-01", batch: 1980, house: "shivaji", occasion: "trek", status: "pending" },
  { id: id(29), uploader: people.member, posted: "2023-12-01T00:00:00Z", captureOn: "2012-12-12", batch: 2010, house: "tilak", occasion: "ncc", status: "clear" },
];
export const taggedShot = id(29);

const users = [
  [people.admin, "Admin", "2001", 1980, "vouched", "admin"],
  [people.uploader, "Chitra", "2002", 1998, "vouched", "alumnus"],
  [people.member, "Esha", "2003", 2004, "vouched", "alumnus"],
  [people.pending, "Farid", "2004", 2012, "pending", "alumnus"],
  [people.tagged, "Gopal", "2005", 2010, "vouched", "alumnus"],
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
  for (const shot of seeds) {
    const year = shot.captureOn == null ? null : Number(shot.captureOn.slice(0, 4));
    await db.query(
      `insert into public.photos (id, uploader_id, display_key, master_key, capture_year, capture_on, decade, batch_year,
         house, occasion, moderation_status, created_at, deleted_at, deleted_by)
       values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3, $4::date,
         $5, $6, $7::public.photo_house, $8::public.occasion, $9, $10::timestamptz,
         case when $11::boolean then '2024-07-01T00:00:00Z'::timestamptz end, case when $11::boolean then $2::uuid end)`,
      [shot.id, shot.uploader, year, shot.captureOn, year == null ? null : Math.floor(year / 10) * 10, shot.batch,
        shot.house, shot.occasion, shot.status, shot.posted, shot.removed ?? false],
    );
  }
  await db.query(`insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '2005', $2)`, [
    taggedShot,
    people.member,
  ]);
  await db.exec(`update public.app_flags set enabled = true where key = 'vouching'`);
}

export async function openFeedWorld(options: { migrated: boolean }) {
  const db = await openChainDb({ before: feedOrderName });
  await seed(db);
  if (options.migrated) await db.exec(feedOrderUp());
  return db;
}

// The Feed's ids in the order the function returns them (not sorted), as one signed-in member.
export const feedIds = async (db: PGlite, who: string, args = "", params: unknown[] = []) =>
  (await asMember<{ id: string }>(db, who, `select id from public.feed_photos(${args})`, params)).rows.map((row) => row.id);

export { asMember, idsOf };
