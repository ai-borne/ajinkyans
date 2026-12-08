import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminPath, enterPath, onboardingPath, waitingPath } from "./member-route.ts";

describe("member routes", () => {
  it("sends a signed-out visitor to sign in", () => {
    const viewer = { userId: null, profile: null };
    assert.equal(enterPath(viewer), "/login");
    assert.equal(waitingPath(viewer), "/login");
    assert.equal(onboardingPath(viewer), "/login");
  });

  it("sends a new account to onboarding and a pending account to the wall", () => {
    assert.equal(enterPath({ userId: "u", profile: null }), "/onboarding");
    assert.equal(enterPath({ userId: "u", profile: { status: "pending" } }), "/waiting");
    assert.equal(waitingPath({ userId: "u", profile: { status: "pending" } }), null);
    assert.equal(onboardingPath({ userId: "u", profile: { status: "pending" } }), "/waiting");
  });

  it("opens the archive only after a vouch", () => {
    const viewer = { userId: "u", profile: { status: "vouched" as const }, vouchingEnabled: true };
    assert.equal(enterPath(viewer), "/archive");
    assert.equal(waitingPath(viewer), "/archive");
    assert.equal(onboardingPath(viewer), "/archive");
  });

  it("opens the archive for a pending profile while vouching is suppressed", () => {
    const viewer = { userId: "u", profile: { status: "pending" as const }, vouchingEnabled: false };
    assert.equal(enterPath(viewer), "/archive");
    assert.equal(waitingPath(viewer), "/archive");
    assert.equal(onboardingPath(viewer), "/archive");
  });

  it("keeps captain appointment on the admin role", () => {
    assert.equal(adminPath("admin"), null);
    assert.equal(adminPath("captain"), "/archive");
  });
});
