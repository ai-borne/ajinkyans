import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles, guardedSourceFiles } from "./source-files.ts";

// The Worker reaches photographs through its bucket binding alone. The signed web API needs a key that can read and
// write every photograph, so it stays with the one command that runs outside Cloudflare and has no binding.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const names = (files: string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, "utf8"))).map((file) => relative(root, file));

const SIGNED_CLIENT = "lib/r2-s3.ts";
const REPAIR_COMMAND = "scripts/backfill-thumbnails.ts";

describe("who may reach photograph storage, and how", () => {
  it("only the repair command loads the signed client, so none of its code or keys can be in the Worker", () => {
    assert.deepEqual(names(guardedSourceFiles(root), /["'][^"']*\/r2-s3(\.ts)?["']/), [REPAIR_COMMAND]);
    assert.deepEqual(names(guardedSourceFiles(root), /aws4fetch/), [SIGNED_CLIENT]);
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    assert.ok(!pkg.dependencies.aws4fetch && pkg.devDependencies.aws4fetch);
  });

  it("nothing the app ships names an R2 key, and the Worker's own types have none", () => {
    assert.deepEqual(names(appSourceFiles(root), /R2_(ACCOUNT_ID|ACCESS_KEY_ID|SECRET_ACCESS_KEY|BUCKET_NAME)/), [SIGNED_CLIENT]);
    assert.doesNotMatch(read("cloudflare-workers.d.ts"), /\bR2_/);
    assert.doesNotMatch(read("worker.ts"), /\bR2_/);
  });

  it("only the storage file touches the bucket, so every key passes its checks", () => {
    assert.deepEqual(names(appSourceFiles(root), /PHOTOS_BUCKET/).filter((file) => !file.endsWith("-fixtures.ts")), ["lib/r2.ts"]);
  });

  it("the README's production secrets and the Worker's declared secrets are the same list, with no R2 key in it", () => {
    const line = /^Worker secrets for production: (.*)$/m.exec(read("../../README.md"))?.[1]?.split(". ")[0] ?? "";
    const documented = [...line.matchAll(/`([A-Z0-9_]+)`/g)].map((match) => match[1]);
    const declared = [...read("cloudflare.config.ts").matchAll(/^\s*([A-Z0-9_]+): bindings\.secret\(\)/gm)].map((match) => match[1]);
    assert.deepEqual(documented.sort(), declared.sort());
    assert.ok(!documented.some((name) => name?.startsWith("R2_")));
  });
});
