import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReleaseHeld } from "./captain-review.ts";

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
