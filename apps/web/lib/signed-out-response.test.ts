import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { clearedCacheResponse, signedOutResponse } from "./signed-out-response.ts";

describe("what a member's browser is told when they sign out", () => {
  const response = signedOutResponse("https://example.test/auth/sign-out");

  it("is sent to the home page with a 303, so the sign-out form's POST is not repeated", () => {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://example.test/");
  });

  it("is not told to clear anything: Chrome holds the page back until its cache is empty, more than a minute on a phone", () => {
    assert.equal(response.headers.get("clear-site-data"), null);
  });

  it("has no body, and is not itself kept by a cache", () => {
    assert.equal(response.body, null);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });

  it("is what the sign-out route sends, once the session is ended", () => {
    const route = readFileSync(join(import.meta.dirname, "../app/auth/sign-out/route.ts"), "utf8");
    assert.match(route, /endSession\("global"\)/);
    assert.match(route, /return signedOutResponse\(request\.url\)/);
    assert.ok(route.indexOf('endSession("global")') < route.indexOf("signedOutResponse(request.url)"));
  });
});

describe("the answer a page asks for in the background, to clear the browser's old copies", () => {
  const response = clearedCacheResponse();

  it("empties the cache and nothing else, and is not itself kept", () => {
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("clear-site-data"), '"cache"');
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
});
