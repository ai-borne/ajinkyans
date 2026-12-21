import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import {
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

  it("opens review for an admin only, and sends every other role back to the Feed", () => {
    assert.equal(reviewPath("admin"), null);
    for (const role of [...profileRoles.filter((value) => value !== "admin"), "", "founder"]) {
      assert.equal(reviewPath(role), "/archive", role);
    }
  });

  it("sends a signed-in viewer from home straight to their own page, with no stop at enter on the way", () => {
    assert.equal(homePath({ userId: "u", profile: { status: "vouched" }, vouchingEnabled: true }), "/archive");
    assert.equal(homePath({ userId: "u", profile: { status: "pending" }, vouchingEnabled: true }), "/waiting");
    assert.equal(homePath({ userId: "u", profile: { status: "pending" }, vouchingEnabled: false }), "/archive");
    assert.equal(homePath({ userId: "u", profile: null }), "/onboarding");
    assert.equal(homePath({ userId: null, profile: null }), "/");
  });

  it("never sends anyone from home to enter, so one request is one hop", () => {
    for (const status of ["vouched", "pending"] as const) {
      for (const vouchingEnabled of [true, false]) {
        assert.notEqual(homePath({ userId: "u", profile: { status }, vouchingEnabled }), "/enter");
      }
    }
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
