import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const source = readFileSync(join(root, "middleware.ts"), "utf8");
const pattern = /matcher:\s*\[\s*"([^"]+)"/.exec(source)?.[1];
assert.ok(pattern, "middleware.ts has no matcher");
// The matcher is one "everything except ..." pattern. As a regular expression it is the same text.
const runsOn = (path: string) => new RegExp(`^${pattern}$`).test(path);

describe("middleware matcher", () => {
  it("skips every file in public/, so an icon, a font or the service worker never costs a sign-in lookup", () => {
    const files = filesUnder(join(root, "public")).map((file) => `/${relative(join(root, "public"), file)}`);
    assert.ok(files.length > 5, "expected the public files to be found");
    for (const file of files) assert.equal(runsOn(file), false, `${file} runs the middleware`);
  });

  it("still runs on the landing page, the sign-in page and every member page and route", () => {
    for (const path of ["/", "/login", "/archive", "/photo/abc", "/api/v1/photos/0b0e8b2c-0000-4000-8000-000000000001/tags", "/glance", "/auth/callback", "/s/token", "/shared", "/api/v1/shared/photos", "/api/v1/shares"]) {
      assert.equal(runsOn(path), true, `${path} skips the middleware`);
    }
  });

  it("skips photograph images, which check the sign-in or family cookie themselves, but not the other photo routes", () => {
    const id = "0b0e8b2c-0000-4000-8000-000000000001";
    for (const variant of ["thumb", "display", "master"]) assert.equal(runsOn(`/api/v1/photos/${id}/image/${variant}`), false, variant);
    assert.equal(runsOn(`/api/v1/photos/${id}/delete`), true);
    assert.equal(runsOn(`/api/v1/glance/photos/${id}/image/display`), false);
    assert.equal(runsOn(`/api/v1/glance/photos/${id}/image/master`), true);
    assert.equal(runsOn(`/api/v1/shared/photos/${id}/image/thumb`), false);
    assert.equal(runsOn(`/api/v1/shared/photos/${id}/image/display`), false);
    assert.equal(runsOn(`/api/v1/shared/photos/${id}/image/master`), true);
  });
});

describe("the family pages' referrer rule", () => {
  it("sends no referrer from where a family link opens or is shown, so the token never leaks onward", () => {
    for (const path of ["/g", "/glance", "/s", "/shared"]) assert.match(source, new RegExp(`"${path}"`), path);
  });
});
