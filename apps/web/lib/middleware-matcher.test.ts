import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { PHOTO_IMAGE_VARIANTS, photoImagePath } from "@ajinkyans/core";

const source = readFileSync(join(import.meta.dirname, "../middleware.ts"), "utf8");
const matcher = /matcher: \[\s*"([^"]+)",?\s*\]/.exec(source)?.[1];

// The framework's own compiler turns the matcher into the pattern that decides, so the test asks the same one.
const compiler = (await import(
  new URL("../node_modules/vinext/dist/server/middleware-matcher-pattern.js", import.meta.url).href
)) as {
  compileMiddlewareMatcherPattern: (source: string) => { regexp?: RegExp; error?: string };
};

function runsOn(path: string): boolean {
  assert.ok(matcher, "middleware matcher not found");
  const compiled = compiler.compileMiddlewareMatcherPattern(matcher);
  assert.ok(compiled.regexp, `matcher does not compile: ${compiled.error}`);
  return compiled.regexp.test(path);
}

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

describe("which requests the middleware runs on", () => {
  it("leaves the photograph image addresses alone, so their own cache headers reach the browser", () => {
    for (const variant of PHOTO_IMAGE_VARIANTS) assert.equal(runsOn(photoImagePath(id, variant)), false, variant);
  });

  it("still runs on every other photograph route, every other api route and every page", () => {
    for (const path of [
      `/api/v1/photos/${id}/tags`,
      `/api/v1/photos/${id}/delete`,
      `/api/v1/photos/${id}/image`,
      `/api/v1/photos/${id}/image/thumb/extra`,
      `/api/v1/photos/${id}/imagery/thumb`,
      "/api/v1/uploads",
      "/api/v1/glance/display-urls",
      "/archive",
      `/photo/${id}`,
      "/",
    ]) {
      assert.equal(runsOn(path), true, path);
    }
  });

  it("still skips the static files it always skipped", () => {
    for (const path of ["/_next/static/chunk.js", "/favicon.ico", "/sw.js"]) assert.equal(runsOn(path), false, path);
  });

  it("is built from the same id shape as the image address", () => {
    assert.match(matcher ?? "", /\[0-9a-f-\]\{36\}\/image\/\(\?:thumb\|display\|master\)\$/);
  });
});
