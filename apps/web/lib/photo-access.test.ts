import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canDeletePhoto } from "./photo-access.ts";

describe("photograph removal", () => {
  it("allows an admin, the batch captain, or the uploader's year captain", () => {
    assert.equal(canDeletePhoto({ role: "admin", captainYears: [], batchYear: 1998, uploaderPassoutYear: 2001 }), true);
    assert.equal(canDeletePhoto({ role: "captain", captainYears: [1998], batchYear: 1998, uploaderPassoutYear: null }), true);
    assert.equal(canDeletePhoto({ role: "captain", captainYears: [2001], batchYear: null, uploaderPassoutYear: 2001 }), true);
    assert.equal(canDeletePhoto({ role: "alumnus", captainYears: [1990], batchYear: 1998, uploaderPassoutYear: 2001 }), false);
  });
});
