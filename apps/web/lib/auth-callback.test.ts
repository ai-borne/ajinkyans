import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { callbackNext, callbackTarget } from "./auth-callback.ts";

const root = join(import.meta.dirname, "..");
const member = { userId: "u", profile: { status: "vouched" as const }, vouchingEnabled: true };

describe("where the sign-in callback sends a member", () => {
  it("defaults to the entry alias when the link names no page, and keeps a same-site page when it does", () => {
    assert.equal(callbackNext(null), "/enter");
    assert.equal(callbackNext("/archive"), "/archive");
    assert.equal(callbackNext("/photo/abc?x=1"), "/photo/abc?x=1");
  });

  it("never follows a link that leaves the site", () => {
    for (const bad of ["//evil.test", "https://evil.test", "evil", "/\\evil.test", "/%2F%2Fevil.test", "javascript:alert(1)", "/%5Cevil.test", "/%5c%5cevil.test", "/%252F%252Fevil.test/%5C", "/\tevil", "/\n/evil.test", "/%09/evil.test", "/%", "///evil.test", "\\\\evil.test"]) {
      assert.equal(callbackNext(bad), "/enter", bad);
    }
  });

  it("sends a member who has a profile straight to their own page, with no stop at enter", () => {
    assert.equal(callbackTarget("/enter", member), "/archive");
    assert.equal(callbackTarget("/enter", { userId: "u", profile: { status: "pending" }, vouchingEnabled: true }), "/waiting");
  });

  it("falls back to the entry alias when it cannot see a profile, which decides again with the full page", () => {
    assert.equal(callbackTarget("/enter", { userId: "u", profile: null }), "/enter");
    assert.equal(callbackTarget("/enter", { userId: null, profile: null }), "/enter");
    assert.equal(callbackTarget("/enter", null), "/enter");
  });

  it("leaves any other requested page alone", () => {
    assert.equal(callbackTarget("/photo/abc", member), "/photo/abc");
  });
});

describe("the callback route", () => {
  const route = readFileSync(join(root, "app/auth/callback/route.ts"), "utf8");

  it("decides where to go with the shared helpers and the shared viewer loader, not its own rules", () => {
    assert.match(route, /callbackNext\(/);
    assert.match(route, /callbackTarget\(/);
    assert.match(route, /loadViewer\(/);
  });

  it("still checks the human check before it exchanges the code", () => {
    assert.ok(route.indexOf("loginClearanceValid") < route.indexOf("exchangeCodeForSession"));
  });
});
