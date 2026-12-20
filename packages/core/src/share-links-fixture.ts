import type { PGlite } from "@electric-sql/pglite";
import { openChainDb, readSupabase } from "./definer-chain-fixture";
import { asMember, asService } from "./former-captain-fixture";

// Phase 10: a database built from the real migrations up to (not including) the one that adds share links, seeded with an
// admin, two vouched members (Ravi shares, Mira shares), a pending member and a member who will lose their place; clear,
// held, pending and removed photographs across two batches; and the whole-archive family link. `migrated` applies Phase
// 10. Links are written as the owner, the way the service role (which skips row rules on Supabase) will write them.
export const shareLinksName = "20261220120000_share_links";
export const shareLinksUp = () => readSupabase(`migrations/${shareLinksName}.sql`);
export const shareLinksDown = () => readSupabase(`rollbacks/${shareLinksName}.down.sql`);
export const shareLinksPre = () => readSupabase(`checks/${shareLinksName}.pre.sql`);
export const shareLinksPost = () => readSupabase(`checks/${shareLinksName}.post.sql`);
// What the migration adds, so the rollback and the checks can look for each one.
export const shareFunctions = ["share_link_header", "shared_photos"] as const;
// The private rule both use: which link is live. Nobody may call it directly.
export const shareHelper = "share_link_live";

const id = (n: number) => `00000000-0000-4000-8000-0000000010${String(n).padStart(2, "0")}`;
export const people = { admin: id(1), ravi: id(2), mira: id(3), pending: id(4), leaver: id(5) };
export const shots = {
  raviOld: id(21),
  raviNew: id(22),
  raviHeld: id(23),
  raviRemoved: id(24),
  miraIn1998: id(25),
  miraIn2004: id(26),
  miraPending: id(27),
  noYear: id(28),
};
export const glanceHash = "fe".repeat(32);

const users = [
  [people.admin, "Admin", "5001", 1980, "vouched", "admin"],
  [people.ravi, "Ravi", "5002", 1998, "vouched", "alumnus"],
  [people.mira, "Mira", "5003", 2004, "vouched", "alumnus"],
  [people.pending, "Farid", "5004", 2012, "pending", "alumnus"],
  [people.leaver, "Lata", "5005", 2001, "vouched", "alumnus"],
] as const;

// Photograph, uploader, batch, status, removed, posted.
const photos = [
  [shots.raviOld, people.ravi, 1998, "clear", false, "2024-01-01T00:00:00Z"],
  [shots.raviHeld, people.ravi, 1998, "quarantined", false, "2024-02-01T00:00:00Z"],
  [shots.miraIn1998, people.mira, 1998, "clear", false, "2024-02-10T00:00:00Z"],
  [shots.raviRemoved, people.ravi, 1998, "clear", true, "2024-02-15T00:00:00Z"],
  [shots.raviNew, people.ravi, 1998, "clear", false, "2024-03-01T00:00:00Z"],
  [shots.miraIn2004, people.mira, 2004, "clear", false, "2024-04-01T00:00:00Z"],
  [shots.miraPending, people.mira, 2004, "pending", false, "2024-04-02T00:00:00Z"],
  [shots.noYear, people.admin, null, "clear", false, "2024-05-01T00:00:00Z"],
] as const;

// Every clear, not removed photograph, newest posted first: what an archive link lists.
export const archiveOrder = [shots.noYear, shots.miraIn2004, shots.raviNew, shots.miraIn1998, shots.raviOld];

async function seed(db: PGlite) {
  for (const [who, name, number, passout, status, role] of users) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [who, `${name.toLowerCase()}@example.test`]);
    await db.query(
      `insert into public.profiles (id, username, school_number, joining_year, passout_year, status, role)
       values ($1, $2, $3, $4::int - 7, $4::int, $5, $6)`,
      [who, name, number, passout, status, role],
    );
  }
  for (const [photo, uploader, batch, status, removed, posted] of photos) {
    await db.query(
      `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, moderation_status, created_at, deleted_at, deleted_by)
       values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', $3, $4,
         $6::timestamptz, case when $5::boolean then '2024-06-01T00:00:00Z'::timestamptz end, case when $5::boolean then $2::uuid end)`,
      [photo, uploader, batch, status, removed, posted],
    );
  }
  await db.query(`insert into public.photo_tags (photo_id, school_number, created_by) values ($1, '5003', $2)`, [
    shots.raviNew,
    people.ravi,
  ]);
  await db.query(`insert into public.archive_glance (id, token_hash, created_by) values (1, $1, $2)`, [glanceHash, people.admin]);
  await db.exec(`update public.app_flags set enabled = true where key = 'vouching'`);
}

export async function openShareWorld(options: { migrated: boolean }) {
  const db = await openChainDb({ before: shareLinksName });
  await seed(db);
  if (options.migrated) await db.exec(shareLinksUp());
  return db;
}

// A distinct, well-formed hash for each test link.
export const hashFor = (n: number) => n.toString(16).padStart(2, "0").repeat(32);

export type LinkInput = {
  hash: string;
  by: string;
  kind: "photo" | "batch" | "member" | "archive";
  photo?: string | null;
  batch?: number | null;
  createdAt?: string;
};

// What the Phase 11 route will write with the service role, for one link.
export const addLink = (db: PGlite, link: LinkInput) =>
  db.query<{ id: string }>(
    `insert into public.share_links (token_hash, created_by, kind, photo_id, batch_year, created_at)
     values ($1, $2, $3::public.share_kind, $4, $5, coalesce($6::timestamptz, now())) returning id`,
    [link.hash, link.by, link.kind, link.photo ?? null, link.batch ?? null, link.createdAt ?? null],
  );
export const revoke = (db: PGlite, hash: string) =>
  db.query(`update public.share_links set revoked_at = now() where token_hash = $1`, [hash]);

export const listedSql = `select id from public.shared_photos($1)`;
export const headerSql = `select * from public.share_link_header($1)`;
// What the family side sees for a link: the photographs listed, newest posted first, read by the server.
export const listed = async (db: PGlite, hash: string) =>
  (await asService<{ id: string }>(db, listedSql, [hash])).rows.map((row) => row.id);
export const header = async (db: PGlite, hash: string) => (await asService(db, headerSql, [hash])).rows;

// One statement as a signed-out visitor.
export async function asAnon<T extends Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.exec("set local role anon");
    const result = await db.query<T>(sql, params);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

// A member's place changes only on the privileged path (as vouching does); the profiles lock refuses anything else.
export const setStatus = (db: PGlite, who: string, status: "pending" | "vouched") =>
  db.exec(`
    begin;
    select set_config('ajinkyans.privileged', '1', true);
    update public.profiles set status = '${status}' where id = '${who}';
    commit;
  `);

// A fresh start for each test: no share links, and every member and photograph as seeded.
export const resetShares = async (db: PGlite) => {
  await setStatus(db, people.leaver, "vouched");
  await db.exec(`
    delete from public.share_links;
    update public.app_flags set enabled = true where key = 'vouching';
    update public.photos set moderation_status = 'clear', deleted_at = null, deleted_by = null
      where id in ('${shots.raviOld}', '${shots.raviNew}', '${shots.miraIn1998}', '${shots.miraIn2004}', '${shots.noYear}');
  `);
};

export { asMember, asService };
