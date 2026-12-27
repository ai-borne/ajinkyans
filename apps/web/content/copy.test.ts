import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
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
    for (const name of ["home", "archive", "photo", "upload", "profile", "review"]) {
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

  it("says who reviews a held photograph in one sentence each, naming an admin and nobody else", () => {
    assert.equal(copy.photo.waiting, "Only you and the admins can see this photograph until an admin approves it.");
    assert.equal(copy.review.lede, "A photograph stays held until an admin allows it.");
    assert.equal(copy.upload.addedHeld, "Photograph added. You can see it now. Your batch can see it once an admin approves it.");
    assert.equal(
      copy.upload.addedManyHeld(3),
      "3 photographs added. You can see them now. Your batch can see them once an admin approves them.",
    );
    // The same in the short message that comes when the sheet is closed.
    assert.equal(copy.upload.news.held, "Photograph added. Your batch can see it once an admin approves it.");
    assert.equal(copy.upload.news.heldMany(3), "3 photographs added. Your batch can see them once an admin approves them.");
    assert.equal(copy.upload.news.heldToo(1), "Your batch can see 1 more once an admin approves it.");
    assert.equal(copy.upload.news.heldToo(8), "Your batch can see 8 more once an admin approves them.");
  });

  it("has no key, and no sentence, about the retired batch role", () => {
    // The retired value is read from the enum mirror, so this test does not spell it (see the retired-role guard in lib).
    const retired = new RegExp(profileRoles.filter((role) => role !== "admin" && role !== "alumnus").join("|"), "i");
    assert.equal(retired.source.length > 0, true);
    assert.deepEqual(leafPaths(copy).filter((path) => retired.test(path)), []);
    assert.equal(screenFiles.includes("admin.ts"), false);
    const words = JSON.stringify(copy, (_key, value: unknown) => (typeof value === "function" ? String(value) : value));
    assert.doesNotMatch(words, retired);
    assert.deepEqual(COPY_KEY_PATHS.filter((path) => retired.test(path) || path.startsWith("admin.")), []);
  });

  it("keeps sentence builders working", () => {
    assert.equal(copy.batch.title(1978), "Batch 1978");
    assert.equal(copy.profile.locked("1204"), "School No. 1204 is locked.");
    assert.equal(copy.upload.retry(1), "Retry 1 photograph");
  });
});
