import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles } from "./source-files.ts";

// What a member reads comes from the content files, whatever went wrong behind it.
const root = join(import.meta.dirname, "..");
const PASSED_ON = /json\(\s*\{\s*error:\s*[\w.?!]*\b(?:error|problem|failure|reason)\??\.message\b/;

describe("the words an answer says", () => {
  it("are the app's own, in every route", () => {
    const files = appSourceFiles(root);
    assert.ok(files.length > 100);
    assert.deepEqual(files.filter((path) => PASSED_ON.test(readFileSync(path, "utf8"))).map((path) => relative(root, path)), []);
  });

  it("the check sees each way of writing it", () => {
    for (const line of ["json({ error: error.message }, 400)", "json({ error: result.error.message })", "json({ error: error?.message })"]) assert.ok(PASSED_ON.test(line), line);
    assert.equal(PASSED_ON.test("json({ error: apiErrors.forbidden }, 403)"), false);
  });
});
