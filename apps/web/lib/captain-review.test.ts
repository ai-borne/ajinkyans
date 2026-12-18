import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReleaseHeld, captainReviewEnabled } from "./captain-review.ts";

describe("the captain review setting", () => {
  it("is off when nothing is set, so a fresh deployment never lets captains release photographs", () => {
    for (const unset of [undefined, null, "", "   "]) assert.equal(captainReviewEnabled(unset), false, String(unset));
  });

  it("is on only for a clear yes, in any case and with stray spaces", () => {
    for (const on of ["on", "ON", "true", "True", "1", "yes", " on ", "true\n"]) assert.equal(captainReviewEnabled(on), true, JSON.stringify(on));
  });

  it("is off for everything else, so a typo can never switch it on", () => {
    for (const off of ["off", "false", "0", "no", "enabled", "onn", "2", "tru", "null", "undefined", "captain"]) {
      assert.equal(captainReviewEnabled(off), false, off);
    }
    for (const notText of [true, false, 1, 0, {}, [], ["on"]]) assert.equal(captainReviewEnabled(notText), false, JSON.stringify(notText));
  });
});

describe("who may release a held photograph", () => {
  it("lets an admin release it whether captain review is on or off", () => {
    assert.equal(canReleaseHeld("admin", false), true);
    assert.equal(canReleaseHeld("admin", true), true);
  });

  it("lets a captain release it only while captain review is on", () => {
    assert.equal(canReleaseHeld("captain", true), true);
    assert.equal(canReleaseHeld("captain", false), false);
  });

  it("never lets an alumnus, an unknown role or no role release it", () => {
    for (const role of ["alumnus", "member", "founder", "", null, undefined]) {
      for (const on of [false, true]) assert.equal(canReleaseHeld(role, on), false, `${String(role)} ${on}`);
    }
  });
});
