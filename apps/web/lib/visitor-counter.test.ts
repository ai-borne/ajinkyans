import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leaveUncounted } from "./visitor-counter.ts";

const page = (cacheControl?: string) => new Headers({ "content-type": "text/html", ...(cacheControl ? { "cache-control": cacheControl } : {}) });
const after = (path: string, status: number, headers = page()) => {
  leaveUncounted(headers, path, status);
  return headers.get("cache-control");
};

// Cloudflare adds its counter to a page on the way out, unless the page says no-transform.
describe("pages the visitor counter is kept off", () => {
  it("is every address a family link opens at, whatever the answer", () => {
    for (const path of ["/s", "/s/made-up", "/s/made-up/more"]) {
      for (const status of [200, 404, 500]) assert.match(after(path, status) ?? "", /\bno-transform\b/, `${path} ${status}`);
    }
  });

  it("is every page that was not found or failed, since a mistyped address can hold anything", () => {
    for (const status of [400, 404, 500]) assert.match(after("//S/made-up", status) ?? "", /\bno-transform\b/);
  });

  it("adds to the page's own cache rule and never replaces or repeats it", () => {
    assert.equal(after("/s/made-up", 404, page("private, no-store")), "private, no-store, no-transform");
    assert.equal(after("/s/made-up", 404, page("no-transform")), "no-transform");
  });

  it("is no other page: the counter still runs on those", () => {
    for (const path of ["/", "/login", "/settings", "/shared", "/something"]) assert.equal(after(path, 200, page("no-store")), "no-store", path);
  });
});
