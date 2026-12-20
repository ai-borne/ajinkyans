import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addLink,
  existing,
  expire,
  expireGlance,
  expiryDown,
  expiryPost,
  expiryPre,
  expiryUp,
  glanceHash,
  hashFor,
  openExpiryWorld,
  people,
} from "./share-link-expiry-fixture";
import { asService, listed } from "./share-links-fixture";

// The read-only queries Sunil runs before and after this phase's migration, tested like code, and the rollback that
// undoes it. The counts of photographs and share links must be the same before and after.
type Row = { n: number; check: string; ok: boolean | null; detail: string };
const oks = (rows: Row[]) => rows.filter((row) => row.ok !== null);
const failing = (rows: Row[]) => oks(rows).filter((row) => !row.ok).map((row) => row.n);
const keep = (rows: Row[]) => rows.filter((row) => row.check.startsWith("KEEP")).map((row) => `${row.check}: ${row.detail}`);
const writes = /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|comment|set)\b/i;

async function run(db: PGlite, sql: string) {
  await db.exec("begin read only");
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}

// Everything in the public schema a rollback must put back as it was: tables, indexes, columns, types, triggers and
// each function's body and grants, and each table's grants.
const catalogue = async (db: PGlite) =>
  (await db.query(
    `select
       (select json_agg(relname::text || coalesce(relacl::text, '') order by relname collate "C") from pg_class
          where relnamespace = 'public'::regnamespace and relkind in ('r', 'i')) as relations,
       (select json_agg(c.relname::text || '.' || a.attname::text || coalesce(a.attacl::text, '') order by c.relname collate "C", a.attnum)
          from pg_attribute a join pg_class c on c.oid = a.attrelid
          where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped) as columns,
       (select json_agg(conname::text order by conname collate "C") from pg_constraint
          where connamespace = 'public'::regnamespace) as constraints,
       (select json_agg(tgname::text order by tgname collate "C") from pg_trigger t join pg_class c on c.oid = t.tgrelid
          where c.relnamespace = 'public'::regnamespace and not t.tgisinternal) as triggers,
       (select json_agg(json_build_object('fn', oid::regprocedure::text, 'body', md5(prosrc), 'acl', proacl::text)
                        order by oid::regprocedure::text collate "C")
          from pg_proc where pronamespace = 'public'::regnamespace) as functions`,
  )).rows[0];

let before: PGlite;
let after: PGlite;
let undone: PGlite;
let odd: PGlite;

beforeAll(async () => {
  [before, after, undone, odd] = await Promise.all([1, 2, 3, 4].map(() => openExpiryWorld({ migrated: false })));
  await Promise.all([after, undone].map((db) => db.exec(expiryUp())));
  await after.exec(expiryUp());
  // On the undone database: one link already over, two live ones for the same batch, and the family link over.
  await addLink(undone, { hash: hashFor(1), by: people.mira, kind: "batch", batch: 1998 });
  await addLink(undone, { hash: hashFor(2), by: people.mira, kind: "batch", batch: 1998 });
  await addLink(undone, { hash: hashFor(3), by: people.mira, kind: "batch", batch: 2004 });
  await expire(undone, hashFor(3));
  await expireGlance(undone);
  await undone.exec(expiryDown());
  await undone.exec(expiryDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone, odd].map((db) => db?.close()));
});

describe("the migration", () => {
  it("is safe to run twice (the after database ran it twice) and adds, removes or ends no photograph or link", async () => {
    const counts = `select (select count(*) from public.photos)::int as photos,
                           (select count(*) from public.share_links)::int as links,
                           (select count(*) from public.share_links where revoked_at is null)::int as unrevoked,
                           (select count(*) from public.archive_glance)::int as glance`;
    expect((await after.query(counts)).rows).toEqual((await before.query(counts)).rows);
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phase 10 applied)", async () => {
    const rows = await run(before, expiryPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(3);
    expect(failing(rows)).toEqual([]);
    expect(expiryPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the photograph count, the share link counts and the whole-archive family link", async () => {
    const kept = keep(await run(before, expiryPre())).join("\n");
    expect(kept).toMatch(/photos=8 not_removed=7 clear=5/);
    expect(kept).toMatch(/share_links=3 revoked=1/);
    expect(kept).toMatch(/archive_glance=1/);
  });

  it("warns once this migration is applied: what it adds is already there", async () => {
    expect(failing(await run(after, expiryPre()))).toEqual([2]);
  });

  it("warns when Phase 10 is not applied", async () => {
    await odd.exec(`drop function public.share_link_header(text); drop function public.shared_photos(text, timestamptz, uuid, integer)`);
    expect(failing(await run(odd, expiryPre()))).toEqual(expect.arrayContaining([1]));
  });
});

describe("the post-check", () => {
  // With Supabase's default grants (as live), this migration alone leaves the service role more than read on
  // archive_glance, so row 6 says not ok until 20261220160000_glance_read_only is applied (glance-read-only tests).
  it("only reads, and says ok to every check but the old link's rights (row 6) once the migration is applied", async () => {
    const rows = await run(after, expiryPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(7);
    expect(failing(rows)).toEqual([6]);
    expect(expiryPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before the migration, for each thing it adds", async () => {
    expect(failing(await run(before, expiryPost()))).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, expiryPost()))).toEqual(keep(await run(before, expiryPre())));
  });

  it("counts live, expired and revoked links for information, without any token or hash", async () => {
    const info = (await run(after, expiryPost())).find((row) => row.check.startsWith("INFO"));
    expect(info?.detail).toBe("live=2 expired=0 revoked=1 live_not_batch=1");
  });
});

describe("the rollback", () => {
  it("leaves the schema exactly as Phase 10 left it, even run twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await run(undone, expiryPre()))).toEqual([]);
  });

  it("never brings an ended link back: an expired one is revoked, and only the newest live link per target is kept", async () => {
    expect(await listed(undone, hashFor(3))).toEqual([]);
    expect(await listed(undone, hashFor(1))).toEqual([]);
    expect((await listed(undone, hashFor(2))).length).toBeGreaterThan(0);
    expect(await listed(undone, existing.batch)).not.toEqual([]);
  });

  it("removes the whole-archive family link once its time was up, so it cannot open again", async () => {
    const { rows } = await asService<{ id: string }>(undone, `select id from public.glance_photos($1)`, [glanceHash]);
    expect(rows).toEqual([]);
    expect((await undone.query(`select 1 from public.archive_glance`)).rows).toEqual([]);
  });

  it("keeps a whole-archive family link that still had time, working as before", async () => {
    const db = await openExpiryWorld({ migrated: true });
    try {
      await db.exec(expiryDown());
      const { rows } = await asService<{ id: string }>(db, `select id from public.glance_photos($1)`, [glanceHash]);
      expect(rows.length).toBeGreaterThan(0);
    } finally {
      await db.close();
    }
  }, 120_000);
});
