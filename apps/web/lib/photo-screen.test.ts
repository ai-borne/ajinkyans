import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoPage } from "./photo-screen.ts";

const now = new Date("2026-12-25T00:00:00Z");

// The Add button and the top bar's buttons are on the same three screens, so both ask here.
describe("which page of photographs an address is", () => {
  it("knows the Feed, a Batch page with its year, and Me, which has nothing to filter", () => {
    assert.deepEqual(photoPage("/archive", now), { batchYear: null, filters: true });
    assert.deepEqual(photoPage("/batch/2001", now), { batchYear: 2001, filters: true });
    assert.deepEqual(photoPage("/me", now), { batchYear: null, filters: false });
  });

  it("is nothing anywhere else, or for a year that cannot be a batch", () => {
    for (const path of ["/", "/settings", "/notifications", "/photo/1", "/batch", "/batch/1200", "/batch/2001/x", "/archive/x", "/me/x"]) {
      assert.equal(photoPage(path, now), null, path);
    }
  });
});
