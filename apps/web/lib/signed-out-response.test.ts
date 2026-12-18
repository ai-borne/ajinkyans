import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { signedOutResponse } from "./signed-out-response.ts";

describe("what a member's browser is told when they sign out", () => {
  const response = signedOutResponse("https://example.test/auth/sign-out");

  it("is sent to the home page with a 303, so the sign-out form's POST is not repeated", () => {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://example.test/");
  });

  it("is told to empty its cache, so photographs kept for a year do not outlast the sign-in on a shared device", () => {
    assert.equal(response.headers.get("clear-site-data"), '"cache"');
  });

  it("is not told to drop cookies or storage here, since the sign-out already ends the session", () => {
    assert.doesNotMatch(response.headers.get("clear-site-data") ?? "", /cookies|storage|executionContexts|\*/);
  });

  it("has no body, and is not itself kept by a cache", () => {
    assert.equal(response.body, null);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });

  it("is what the sign-out route sends, once the session is ended", () => {
    const route = readFileSync(join(import.meta.dirname, "../app/auth/sign-out/route.ts"), "utf8");
    assert.match(route, /signOut\(\)/);
    assert.match(route, /return signedOutResponse\(request\.url\)/);
    assert.ok(route.indexOf("signOut()") < route.indexOf("signedOutResponse(request.url)"));
  });
});
