import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_ONLY, LOAD_AS_COPY, LOAD_DONE, parseDatabaseRestoreArgs, restoreScript, tooOld } from "./restore-database.ts";

const migrations = ["20260101000000_a.sql", "20260201000000_b.sql", "20260301000000_c.sql"];
const asked = ["--backup=/tmp/backup.dump.gpg", "--host=aws-0-ap-south-1.pooler.supabase.com", "--project=abcdefghijklmnopqrst"];

describe("what the database restore is asked for", () => {
  it("a backup, and the new project it goes into", () => {
    assert.deepEqual(parseDatabaseRestoreArgs(["--", ...asked]), {
      ok: true, backup: "/tmp/backup.dump.gpg", host: "aws-0-ap-south-1.pooler.supabase.com", project: "abcdefghijklmnopqrst", appliedAfter: null,
    });
    assert.equal(parseDatabaseRestoreArgs([...asked, "--applied-after=20260301000000"]).ok, true);
  });

  it("refuses anything unclear, so that a slip never picks the database", () => {
    for (const argv of [[], asked.slice(1), asked.slice(0, 2), [...asked, "--force"], ["--backup=x", "--host=evil.example", asked[2]!], [...asked.slice(0, 2), "--project=x;y"], [...asked, "--applied-after=march"]])
      assert.equal(parseDatabaseRestoreArgs(argv).ok, false, argv.join(" "));
  });
});

describe("the order of a restore", () => {
  const parts = (appliedAfter: string | null) => restoreScript({ migrations, appliedAfter, read: (name) => `-- ${name}`, data: ["-- accounts", "-- app"], check: "-- check" });

  it("refuses a database that is not empty before anything else, so the live one can never be written over", () => {
    assert.equal(parts(null)[0], EMPTY_ONLY);
    assert.match(EMPTY_ONLY, /raise exception/);
    assert.match(EMPTY_ONLY, /auth\.users/);
  });

  it("builds the tables and their rights from the migrations, and takes only the rows from the backup", () => {
    assert.deepEqual(parts(null), [EMPTY_ONLY, ...migrations.map((name) => `-- ${name}`), LOAD_AS_COPY, "-- accounts", "-- app", LOAD_DONE, "-- check"]);
  });

  it("applies a migration the backup did not know after the rows, as it happened on the live database", () => {
    assert.deepEqual(parts("20260201000000"), [EMPTY_ONLY, "-- 20260101000000_a.sql", LOAD_AS_COPY, "-- accounts", "-- app", LOAD_DONE, "-- 20260201000000_b.sql", "-- 20260301000000_c.sql", "-- check"]);
  });

  it("refuses a migration it does not know", () => {
    assert.throws(() => parts("20260202000000"), /no migration/);
  });

  it("switches the triggers back on after the rows", () => {
    assert.match(LOAD_AS_COPY, /session_replication_role = replica/);
    assert.match(LOAD_DONE, /reset session_replication_role/);
  });
});

describe("the tool that opens a backup", () => {
  it("has to be at least as new as the server the backup came from", () => {
    assert.equal(tooOld("pg_restore (PostgreSQL) 16.13 (Homebrew)"), true);
    assert.equal(tooOld("pg_restore (PostgreSQL) 17.12"), false);
    assert.equal(tooOld("pg_restore (PostgreSQL) 18.7 (Homebrew)"), false);
    assert.equal(tooOld("something else"), true);
  });
});
