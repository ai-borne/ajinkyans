import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";

// The photos bucket, the Worker and the AI check must be reached in one Cloudflare account. Which one is said in
// apps/web/.env, which git ignores: this repository is public, so the id is never written in a file it holds.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const ACCOUNT_ID = /\b[0-9a-f]{32}\b/;

describe("which Cloudflare account development and deploys use", () => {
  it("is asked for by name in the example file, with no value", () => {
    assert.match(read(".env.example"), /^CLOUDFLARE_ACCOUNT_ID=$/m);
  });

  it("is kept in a file git ignores", () => {
    const ignored = read(".gitignore").split("\n");
    assert.ok(ignored.includes(".env"));
  });

  it("is never written in the config, the examples or the README", () => {
    assert.ok(!("accountId" in config));
    assert.ok(!("settings" in config));
    for (const path of ["cloudflare.config.ts", ".env.example", ".dev.vars.example", "../../.env.example", "../../README.md"]) {
      assert.doesNotMatch(read(path), ACCOUNT_ID, path);
    }
  });
});
