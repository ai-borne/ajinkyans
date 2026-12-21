import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { addLink, hashFor, people, revoke, shots } from "./share-links-fixture";
import { callers, extra, openCountsWorld } from "./public-counts-fixture";

// Phase 14: a member deletes their own account. The world is the database as it is live (every migration through Phase
// 12, Supabase's default grants) with the public-counts world's members: an admin, Ravi (uploads), Mira (uploads), Lata,
// Farid (pending), Kiran (a former batch captain, still on record in retired_batch_captains) and Neha (pending), plus a
// newcomer with no profile yet. On top of that, everything an account can leave behind in someone else's rows: likes
// both ways, tags made on another member's photograph, a report, a vouch, a photograph one member removed for another,
// family links for a batch (one revoked) and the whole-archive family link the admin made.
// `migrated` applies Phase 14.
export const deletionName = "20261221140000_account_deletion";
export const deletionUp = () => readSupabase(`migrations/${deletionName}.sql`);
export const deletionDown = () => readSupabase(`rollbacks/${deletionName}.down.sql`);
export const deletionPre = () => readSupabase(`checks/${deletionName}.pre.sql`);
export const deletionPost = () => readSupabase(`checks/${deletionName}.post.sql`);

export const miraRemoved = "00000000-0000-4000-8000-000000001401";
export const links = { raviBatch: hashFor(0x41), raviRevoked: hashFor(0x42), miraBatch: hashFor(0x43) };
export { callers, extra, people, shots };

// Every reference to a member (public.profiles), as "table.column rule", sorted. Before: as it is live. After: as Phase
// 14 writes it. The checks in supabase/checks/ spell the same lists in SQL, and their tests hold the two together.
const live = {
  "archive_glance.created_by": "no action",
  "member_blocks.blocked_id": "cascade",
  "member_blocks.blocker_id": "cascade",
  "notifications.actor_id": "cascade",
  "notifications.user_id": "cascade",
  "photo_likes.profile_id": "cascade",
  "photo_reports.reporter_id": "cascade",
  "photo_reports.resolved_by": "empty",
  "photo_tags.created_by": "no action",
  "photos.deleted_by": "no action",
  "photos.uploader_id": "no action",
  "retired_batch_captains.appointed_by": "no action",
  "retired_batch_captains.profile_id": "no action",
  "share_links.created_by": "cascade",
  "vouches.subject_id": "cascade",
  "vouches.vouched_by": "no action",
};
const kept = Object.fromEntries(Object.entries(live).filter(([reference]) => !reference.startsWith("retired_batch_captains.")));
export const REFERENCES_BEFORE = live;
export const REFERENCES_AFTER = {
  ...kept,
  "photo_tags.created_by": "empty",
  "photos.deleted_by": "empty",
  "photos.uploader_id": "cascade",
  "vouches.vouched_by": "empty",
};

// Every foreign key that points at public.profiles, with what happens to the row when the member goes.
export const referencesSql = `
  select coalesce(json_object_agg(c.conrelid::regclass::text || '.' || a.attname,
           case c.confdeltype when 'a' then 'no action' when 'c' then 'cascade' when 'n' then 'empty'
                              when 'r' then 'restrict' else 'default' end
           order by c.conrelid::regclass::text, a.attname), '{}') as refs
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass`;
export const references = async (db: PGlite) => (await db.query<{ refs: Record<string, string> }>(referencesSql)).rows[0]?.refs;

async function seed(db: PGlite) {
  await db.query( `insert into public.retired_batch_captains (passout_year, profile_id, appointed_by) values (1998, $1, $2)`, [
    extra.formerCaptain,
    people.admin,
  ]);
  // A photograph of Mira's that Ravi removed in his captain days: when Ravi goes, it stays, without a remover.
  await db.query(
    `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, moderation_status, deleted_at, deleted_by)
     values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', 2004, 'clear',
       '2024-07-01T00:00:00Z', $3)`,
    [miraRemoved, people.mira, people.ravi],
  );
  for (const [photo, who] of [
    [shots.raviNew, people.mira],
    [shots.raviOld, people.leaver],
    [shots.miraIn2004, people.ravi],
  ] as const) {
    await db.query( `insert into public.photo_likes (photo_id, profile_id) values ($1, $2)`, [photo, who]);
  }
  for (const [photo, number, who] of [
    [shots.raviOld, "5005", people.mira],
    [shots.miraIn1998, "5005", people.ravi],
    [shots.miraIn2004, "5002", people.mira],
  ] as const) {
    await db.query( `insert into public.photo_tags (photo_id, school_number, created_by) values ($1, $2, $3)`, [photo, number, who]);
  }
  await db.query( `insert into public.photo_reports (photo_id, reporter_id, reason) values ($1, $2, 'other')`, [shots.raviOld, people.mira]);
  await db.query(
    `insert into public.vouches (subject_id, vouched_by, school_number, ip_hash) values ($1, $2, '5005', repeat('a', 64))`,
    [people.leaver, people.ravi],
  );
  await addLink(db, { hash: links.raviBatch, by: people.ravi, kind: "batch", batch: 1998 });
  await addLink(db, { hash: links.raviRevoked, by: people.ravi, kind: "batch", batch: 2001 });
  await revoke(db, links.raviRevoked);
  await addLink(db, { hash: links.miraBatch, by: people.mira, kind: "batch", batch: 2004 });
}

export async function openDeletionWorld(options: { migrated: boolean }) {
  const db = await openCountsWorld({ migrated: true });
  await seed(db);
  if (options.migrated) await db.exec(deletionUp());
  return db;
}

// What Supabase's sign-in service does when an account is deleted: it removes the auth user, and the database cascades.
export const deleteAccountSql = `delete from auth.users where id = $1`;

/**
 * Deletes one account as Supabase's sign-in service would, after `setup` (run as the owner), then reads the outcome, all
 * in one transaction that is rolled back. Gives "ran" or the error code, and what `read` saw after a delete that ran.
 */
export async function afterDeleting<T>(db: PGlite, who: string, read: () => Promise<T>, setup = "") {
  await db.exec("begin");
  try {
    if (setup) await db.exec(setup);
    const outcome = await db.query(deleteAccountSql, [who]).then(
      () => "ran",
      (error: { code?: string }) => String(error.code),
    );
    return { outcome, seen: outcome === "ran" ? await read() : undefined };
  } finally {
    await db.exec("rollback");
  }
}

// Gives a member a role, as setup for afterDeleting: only the privileged path may change a role.
export const makeRole = (who: string, role: "admin" | "alumnus") =>
  `select set_config('ajinkyans.privileged', '1', true); update public.profiles set role = '${role}' where id = '${who}';`;

// How many rows each table holds, for comparing a database before and after.
const COUNTED = [
  "profiles", "photos", "photo_tags", "photo_likes", "photo_reports", "notifications", "vouches", "share_links",
  "member_blocks", "archive_glance",
] as const;
export const rowCounts = async (db: PGlite) =>
  Object.fromEntries(
    await Promise.all(
      COUNTED.map(async (table) => [table, Number((await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0]?.n)] as const),
    ),
  );

export const previewSql = `select * from public.account_deletion_preview()`;
export type Preview = { photographs: number; likes: number; links: number; last_admin: boolean };

// Every function in public with its body and grants, and every right on every table but the one Phase 14 drops.
export const catalogueSql = `
  select json_build_object(
    'functions', (select json_agg(json_build_object('fn', oid::regprocedure::text, 'body', md5(prosrc), 'acl', proacl::text)
                  order by oid::regprocedure::text collate "C") from pg_proc where pronamespace = 'public'::regnamespace),
    'triggers', (select json_agg(tgrelid::regclass::text || ' ' || tgname order by 1) from pg_trigger where not tgisinternal),
    'rights', (select json_agg(json_build_object('on', c.relname, 'acl', c.relacl::text,
                 'columns', (select json_agg(a.attname || ' ' || a.attacl::text order by a.attname)
                             from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null))
                 order by c.relname collate "C")
               from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S', 'p')
                 and c.relname not like 'retired_batch_captains%'),
    'nullable', (select json_agg(attrelid::regclass::text || '.' || attname || ' ' || attnotnull order by 1)
                 from pg_attribute where attrelid in ('public.photo_tags'::regclass, 'public.vouches'::regclass)
                   and attname in ('created_by', 'vouched_by'))) as catalogue`;
export const catalogue = async (db: PGlite) => (await db.query<{ catalogue: unknown }>(catalogueSql)).rows[0]?.catalogue;

export const retiredThere = async (db: PGlite) =>
  (await db.query<{ there: boolean }>(`select to_regclass('public.retired_batch_captains') is not null as there`)).rows[0]?.there;
