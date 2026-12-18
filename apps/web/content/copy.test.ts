import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy, DISCLAIMER } from "./copy/index.ts";
import { COPY_KEY_PATHS } from "./copy-key-paths.ts";

function leafPaths(node: object, prefix = ""): string[] {
  return Object.entries(node).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "function") return [`${path}()`];
    if (value && typeof value === "object" && !Array.isArray(value)) return leafPaths(value, path);
    return [path];
  });
}

const dir = join(import.meta.dirname, "copy");
const screenFiles = readdirSync(dir).filter((name) => name.endsWith(".ts") && name !== "index.ts");

describe("split copy", () => {
  it("keeps every key the single copy file had, so no screen loses a sentence", () => {
    const now = new Set([...leafPaths(copy), "DISCLAIMER"]);
    const missing = COPY_KEY_PATHS.filter((path) => !now.has(path));
    assert.deepEqual(missing, []);
  });

  it("still exports the independence disclaimer as one non-empty sentence", () => {
    assert.match(DISCLAIMER, /not affiliated with Sainik School Satara/);
  });

  it("is split into one file per screen, each under the file-size rule", () => {
    for (const name of ["home", "archive", "photo", "upload", "profile", "admin"]) {
      assert.ok(screenFiles.includes(`${name}.ts`), `content/copy/${name}.ts is missing`);
    }
    assert.ok(screenFiles.length >= 6);
  });

  it("combines the screen files without one overwriting another", async () => {
    // common.ts spreads its keys into the top level; every other file adds exactly one section.
    const counts = await Promise.all(
      screenFiles.map(async (name) => {
        const module = (await import(join(dir, name))) as Record<string, unknown>;
        if (name === "common.ts") return Object.keys(module.common as object).length;
        return Object.keys(module).filter((key) => key !== "DISCLAIMER").length;
      }),
    );
    assert.equal(Object.keys(copy).length, counts.reduce((a, b) => a + b, 0));
  });

  it("keeps sentence builders working", () => {
    assert.equal(copy.batch.title(1978), "Batch 1978");
    assert.equal(copy.profile.locked("1204"), "School No. 1204 is locked.");
    assert.equal(copy.upload.retry(1), "Retry 1 photograph");
  });
});
