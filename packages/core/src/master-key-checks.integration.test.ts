import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { masterKeyPost, masterKeyPre, masterKeyUp, openMasterKeyWorld } from "./master-key-fixture";
import { failing, keep, oks, onlyReads, runChecks } from "./read-only-checks";

// The read-only queries Sunil runs in the SQL editor before and after applying the master key migration, tested like code.
let db: PGlite;
let preRows: Awaited<ReturnType<typeof runChecks>>;
let earlyPost: typeof preRows;

beforeAll(async () => {
  db = await openMasterKeyWorld({ migrated: false });
  preRows = await runChecks(db, masterKeyPre());
  earlyPost = await runChecks(db, masterKeyPost());
  await db.exec(masterKeyUp());
}, 120_000);
afterAll(async () => {
  await db?.close();
});

describe("the pre-check", () => {
  it("only reads, and says ok to every check on the database as it is live", () => {
    expect(oks(preRows)).toHaveLength(2);
    expect(failing(preRows)).toEqual([]);
    onlyReads(masterKeyPre());
  });

  it("warns once the migration is applied", async () => {
    expect(failing(await runChecks(db, masterKeyPre()))).toEqual([1]);
  });
});

describe("the post-check", () => {
  it("only reads, and says ok once the migration is applied", async () => {
    const rows = await runChecks(db, masterKeyPost());
    expect(oks(rows)).toHaveLength(1);
    expect(failing(rows)).toEqual([]);
    onlyReads(masterKeyPost());
  });

  it("says not ok, without stopping, before the migration", () => {
    expect(failing(earlyPost)).toEqual([1]);
  });

  it("carries the same KEEP rows as the pre-check", async () => {
    expect(keep(preRows)).toHaveLength(2);
    expect(keep(await runChecks(db, masterKeyPost()))).toEqual(keep(preRows));
  });

  it("says not ok when the rule is missing, or takes a file that is not built from the photograph's id", async () => {
    const drop = `alter table public.photos drop constraint photos_master_key`;
    for (const change of [
      drop,
      `${drop}, add constraint photos_master_key check (master_key like '%/master.webp' or master_key like '%/master.jpg')`,
      `${drop}, add constraint photos_master_key check (master_key in ('photos/' || id::text || '/master.webp', '/master.jpg'))`,
    ]) {
      await db.exec("begin");
      try {
        await db.exec(change);
        // Inside the open transaction, so not through runChecks, which starts its own.
        const { rows } = await db.query<{ n: number; ok: boolean | null }>(masterKeyPost());
        expect({ change, ok: rows.find((row) => row.n === 1)?.ok }).toEqual({ change, ok: false });
      } finally {
        await db.exec("rollback");
      }
    }
  });
});
