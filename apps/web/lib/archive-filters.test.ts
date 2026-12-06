import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decadeOptions, toPhotoFilters } from "./archive-filters.ts";

describe("archive filters", () => {
  it("lists decades from 1960 through the current decade", () => {
    assert.deepEqual(decadeOptions(new Date("2026-12-06T00:00:00Z")).slice(-2), [2010, 2020]);
    assert.equal(decadeOptions(new Date("2026-12-06T00:00:00Z"))[0], 1960);
  });

  it("drops a school number that is not 1 to 6 digits and keeps a valid cursor", () => {
    const filters = toPhotoFilters({
      batch: "1998",
      decade: "",
      house: "karve",
      occasion: "",
      schoolNumber: "12ab",
      cursor: { before: "2020-01-01T00:00:00Z", beforeId: "photo-1" },
    });
    assert.equal(filters.batchYear, 1998);
    assert.equal(filters.schoolNumber, null);
    assert.equal(filters.house, "karve");
    assert.equal(filters.beforeId, "photo-1");
  });
});
