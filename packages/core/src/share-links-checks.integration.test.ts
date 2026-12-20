import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addLink,
  asService,
  glanceHash,
  hashFor,
  openShareWorld,
  people,
  shareLinksDown,
  shareLinksPost,
  shareLinksPre,
  shareLinksUp,
  shots,
} from "./share-links-fixture";

// The read-only queries Sunil runs before and after Phase 10, tested like code, and the rollback that undoes it.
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

// Everything in the public schema a rollback must put back as it was: tables, types and each function's body and grants.
const catalogue = async (db: PGlite) =>
  (await db.query(
    `select
       (select json_agg(relname::text order by relname collate "C") from pg_class
          where relnamespace = 'public'::regnamespace and relkind in ('r', 'i')) as relations,
       (select json_agg(typname::text order by typname collate "C") from pg_type
          where typnamespace = 'public'::regnamespace and typtype = 'e') as types,
       (select json_agg(json_build_object('fn', oid::regprocedure::text, 'body', md5(prosrc), 'acl', proacl::text)
                        order by oid::regprocedure::text collate "C")
          from pg_proc where pronamespace = 'public'::regnamespace) as functions`,
  )).rows[0];

let before: PGlite;
let after: PGlite;
let undone: PGlite;
let odd: PGlite;

beforeAll(async () => {
  [before, after, undone, odd] = await Promise.all([1, 2, 3, 4].map(() => openShareWorld({ migrated: false })));
  await Promise.all([after, undone].map((db) => db.exec(shareLinksUp())));
  await after.exec(shareLinksUp());
  await addLink(after, { hash: hashFor(1), by: people.ravi, kind: "archive" });
  await addLink(after, { hash: hashFor(2), by: people.mira, kind: "photo", photo: shots.raviNew });
  await after.query(`update public.share_links set revoked_at = now() where token_hash = $1`, [hashFor(2)]);
  await addLink(undone, { hash: hashFor(1), by: people.ravi, kind: "archive" });
  await undone.exec(shareLinksDown());
  await undone.exec(shareLinksDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone, odd].map((db) => db?.close()));
});

describe("the migration", () => {
  it("is safe to run twice (the after database ran it twice) and changes no photograph", async () => {
    const count = `select count(*)::int as n from public.photos where moderation_status = 'clear' and deleted_at is null`;
    expect((await after.query(count)).rows).toEqual((await before.query(count)).rows);
  });
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is today (Phases 8 and 8b applied)", async () => {
    const rows = await run(before, shareLinksPre());
    expect(oks(rows).length).toBeGreaterThanOrEqual(4);
    expect(failing(rows)).toEqual([]);
    expect(shareLinksPre().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("keeps the photograph count and the whole-archive family link", async () => {
    const kept = keep(await run(before, shareLinksPre())).join("\n");
    expect(kept).toMatch(/photos=8 not_removed=7 clear=5/);
    expect(kept).toMatch(/archive_glance=1/);
  });

  it("warns once Phase 10 is applied: what it adds is already there", async () => {
    expect(failing(await run(after, shareLinksPre()))).toEqual([4]);
  });

  it("warns when Phase 8 is not applied", async () => {
    await odd.exec(`drop table public.member_blocks cascade`);
    expect(failing(await run(odd, shareLinksPre()))).toEqual(expect.arrayContaining([1]));
  });
});

describe("the post-check", () => {
  it("only reads, and says ok to every check once Phase 10 is applied", async () => {
    const rows = await run(after, shareLinksPost());
    expect(oks(rows).length).toBeGreaterThanOrEqual(6);
    expect(failing(rows)).toEqual([]);
    expect(shareLinksPost().replace(/--.*$/gm, "")).not.toMatch(writes);
  });

  it("says not ok before Phase 10, for each thing it adds, and ok that Phase 8 and the family link are untouched", async () => {
    expect(failing(await run(before, shareLinksPost()))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(await run(after, shareLinksPost()))).toEqual(keep(await run(before, shareLinksPre())));
  });

  it("counts live and revoked links for information, without any token or hash", async () => {
    const info = (await run(after, shareLinksPost())).find((row) => row.check.startsWith("INFO"));
    expect(info?.detail).toBe("live=1 revoked=1");
  });
});

describe("the rollback", () => {
  it("drops the functions, the table and the type, leaving the schema exactly as before, even run twice", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
  });

  it("leaves the database ready for the pre-check again", async () => {
    expect(failing(await run(undone, shareLinksPre()))).toEqual([]);
  });

  it("leaves the whole-archive family link working", async () => {
    const { rows } = await asService<{ id: string }>(undone, `select id from public.glance_photos($1)`, [glanceHash]);
    expect(rows.map((row) => row.id)).toContain(shots.raviNew);
  });
});
