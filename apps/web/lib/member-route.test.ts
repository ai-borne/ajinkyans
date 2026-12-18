import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import {
  adminPath,
  archiveEntry,
  enterPath,
  homePath,
  loginErrorCopy,
  memberRouteAllows,
  onboardingPath,
  reviewPath,
  waitingPath,
} from "./member-route.ts";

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

  it("opens review for an admin or a captain and sends an alumnus back to the archive, when captain review is on", () => {
    assert.equal(reviewPath("admin", true), null);
    assert.equal(reviewPath("captain", true), null);
    assert.equal(reviewPath("alumnus", true), "/archive");
  });

  it("opens review for an admin only, and sends a captain back to the archive, while captain review is off", () => {
    assert.equal(reviewPath("admin", false), null);
    assert.equal(reviewPath("captain", false), "/archive");
    assert.equal(reviewPath("alumnus", false), "/archive");
    assert.equal(reviewPath("", false), "/archive");
  });

  it("sends a signed-in viewer with a profile from home to enter and leaves a signed-out viewer on the home page", () => {
    assert.equal(homePath({ userId: "u", profile: { status: "vouched" } }), "/enter");
    assert.equal(homePath({ userId: "u", profile: { status: "pending" } }), "/enter");
    assert.equal(homePath({ userId: null, profile: null }), "/");
    assert.equal(homePath({ userId: "u", profile: null }), enterPath({ userId: "u", profile: null }));
  });

  it("maps a turnstile failure and an unknown code to the same sign-in sentence", () => {
    assert.equal(loginErrorCopy("turnstile"), copy.login.expired);
    assert.equal(loginErrorCopy("oauth"), copy.login.expired);
    assert.equal(loginErrorCopy(undefined), null);
  });

  it("does not let a glance cookie satisfy enterPath, the archive, or a member photo URL", () => {
    const glanceCookie = "ab".repeat(32);
    const signedOut = { userId: null, profile: null };
    assert.equal(enterPath(signedOut), "/login");
    assert.equal(archiveEntry(signedOut, glanceCookie), "/login");
    assert.equal(memberRouteAllows({ userId: null, glanceCookie }), false);
    const member = { userId: "u", profile: { status: "vouched" as const }, vouchingEnabled: true };
    assert.equal(archiveEntry(member, glanceCookie), "/archive");
    assert.equal(memberRouteAllows({ userId: member.userId, glanceCookie }), true);
  });
});
