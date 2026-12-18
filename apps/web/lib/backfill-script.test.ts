import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const script = readFileSync(join(root, "scripts/backfill-thumbnails.ts"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };

function run(args: string[], env: Record<string, string> = {}) {
  return spawnSync(
    process.execPath,
    ["--import", "./test-register.mjs", "--experimental-strip-types", "scripts/backfill-thumbnails.ts", ...args],
    // Only the variables a test gives, so a developer's real keys can never leak into a test run.
    { cwd: root, env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" },
  );
}

describe("the backfill command", () => {
  it("is a dry run unless --apply is given, and accepts no other argument", () => {
    assert.match(script, /process\.argv\.includes\("--apply"\)/);
    assert.match(script, /apply: false|const apply = /);
    const refused = run(["--force"]);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /--apply/);
  });

  it("stops before touching anything, and names what is missing without printing any value", () => {
    const result = run([], { SUPABASE_URL: "https://example.invalid", R2_BUCKET_NAME: "bucket-name-value" });
    assert.equal(result.status, 2);
    for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) {
      assert.ok(result.stderr.includes(name), name);
    }
    assert.doesNotMatch(result.stderr + result.stdout, /example\.invalid|bucket-name-value/);
  });

  it("is run from the package scripts, as a dry run by default", () => {
    assert.match(pkg.scripts["backfill:thumbnails"] ?? "", /scripts\/backfill-thumbnails\.ts/);
    assert.doesNotMatch(pkg.scripts["backfill:thumbnails"] ?? "", /--apply/);
  });

  it("uses the service role only here, reads the three things it needs, and never prints the environment", () => {
    assert.match(script, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.doesNotMatch(script, /console\.[a-z]+\([^)]*process\.env/);
    assert.doesNotMatch(script, /console\.[a-z]+\([^)]*(SERVICE_ROLE|SECRET|ACCESS_KEY)/);
    assert.match(script, /select\("id, display_key, master_key, thumb_key, width, height"\)/);
  });

  it("tells the operator to apply the migration first when the new columns are not there", () => {
    assert.match(script, /42703/);
    assert.match(script, /20261218120000_photo_thumbnails/);
  });

  it("changes only the thumbnail columns and display_key of a photograph, one photograph at a time", () => {
    assert.match(script, /\.update\(values\)\s*\.eq\("id", id\)/);
    assert.doesNotMatch(script, /\.delete\(|deletePhotoObjects|\.insert\(/);
  });

  it("makes both copies from the stored master with the same encoder the uploads use", () => {
    assert.match(script, /encodeCopies: encodeDerivedCopies/);
    assert.match(script, /from "\.\.\/lib\/image-encode"/);
  });

  it("says in its first lines that a real run also replaces the display file, and that the master is never written", () => {
    const header = script.split("\n").slice(0, 12).join("\n");
    assert.match(header, /display/i);
    assert.match(header, /master/i);
    assert.match(header, /dry run/i);
  });

  it("exits with a failure when any photograph failed", () => {
    assert.match(script, /process\.exitCode = outcome\.summary\.failed > 0 \? 1 : 0/);
  });
});
