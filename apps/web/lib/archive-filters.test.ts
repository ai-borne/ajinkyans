import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decadeOptions, toPhotoFilters } from "./archive-filters.ts";

describe("archive filters", () => {
  it("lists decades from 1960 through the current decade", () => {
    assert.deepEqual(decadeOptions(new Date("2026-12-06T00:00:00Z")).slice(-2), [2010, 2020]);
    assert.equal(decadeOptions(new Date("2026-12-06T00:00:00Z"))[0], 1960);
  });

  it("drops a school number that is not 1 to 6 digits and keeps a capture-date cursor", () => {
    const filters = toPhotoFilters({
      batch: "1998",
      decade: "",
      house: "karve",
      occasion: "",
      schoolNumber: "12ab",
      cursor: { captureOn: "1998-06-21", createdAt: "2020-01-01T00:00:00Z", id: "photo-1" },
    });
    assert.equal(filters.batchYear, 1998);
    assert.equal(filters.schoolNumber, null);
    assert.equal(filters.house, "karve");
    assert.deepEqual(filters.cursor, {
      captureOn: "1998-06-21",
      createdAt: "2020-01-01T00:00:00Z",
      id: "photo-1",
    });
  });

  it("keeps a null capture date when the cursor is an undated photograph", () => {
    const filters = toPhotoFilters({
      batch: "",
      decade: "",
      house: "",
      occasion: "",
      schoolNumber: "1204",
      cursor: { captureOn: null, createdAt: "2020-01-01T00:00:00Z", id: "photo-2" },
    });
    assert.equal(filters.schoolNumber, "1204");
    assert.equal(filters.cursor?.captureOn, null);
    assert.equal(filters.cursor?.createdAt, "2020-01-01T00:00:00Z");
    assert.equal(filters.cursor?.id, "photo-2");
  });
});
