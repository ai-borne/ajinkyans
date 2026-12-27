import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIGN_IN_PROVIDERS } from "@ajinkyans/core";
import { appleOffered, offeredProviders } from "./sign-in-providers.ts";

describe("the ways to sign in that are offered", () => {
  it("are all of the shared list when Apple is switched on", () => {
    assert.deepEqual(offeredProviders({ APPLE_SIGN_IN: "on" }), [...SIGN_IN_PROVIDERS]);
  });

  it("are all but Apple for anything else, so one setting switches it off and a missing one never switches it on", () => {
    for (const value of ["off", "", undefined, "ON ", "true"]) {
      assert.deepEqual(offeredProviders({ APPLE_SIGN_IN: value }), ["google"], String(value));
      assert.equal(appleOffered({ APPLE_SIGN_IN: value }), false);
    }
  });
});
