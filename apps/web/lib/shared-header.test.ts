import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copy } from "@/content/copy";
import { sharedHeader } from "./shared-header.ts";

// The words at the top of a family link's page: what is shared, and who shared it. Only the sharer's name and pass-out
// year are ever known here; the database gives nothing else about them.
describe("shared header", () => {
  it("says who shared a batch, with their own batch, from the content file", () => {
    const header = sharedHeader({ sharerName: "Ravi", sharerPassoutYear: 1998, kind: "batch", batchYear: 1995 });
    assert.equal(header.byline, copy.shared.sharedBy("Ravi", 1998));
    assert.equal(header.byline, "Shared by Ravi, Batch of 1998");
    assert.equal(header.title, copy.shared.batchTitle(1995));
  });

  it("leaves the batch part out when the sharer's year is missing or not a year", () => {
    for (const year of [null, Number.NaN, 0, 19.5] as const) {
      const header = sharedHeader({ sharerName: "Ravi", sharerPassoutYear: year, kind: "batch", batchYear: 1995 });
      assert.equal(header.byline, copy.shared.sharedByName("Ravi"), String(year));
    }
  });

  it("titles an older link that is not a batch link (made before Phase 11, still live for its last hours) plainly", () => {
    for (const kind of ["photo", "member", "archive"] as const) {
      assert.equal(sharedHeader({ sharerName: "Mira", sharerPassoutYear: 2004, kind, batchYear: null }).title, copy.shared.title);
    }
    assert.equal(sharedHeader({ sharerName: "Mira", sharerPassoutYear: 2004, kind: "batch", batchYear: null }).title, copy.shared.title);
  });

  it("uses the content file's stand-in when the name is blank, and never a school number", () => {
    const header = sharedHeader({ sharerName: "  ", sharerPassoutYear: 2004, kind: "batch", batchYear: 2004 });
    assert.equal(header.byline, copy.shared.sharedBy(copy.shared.someone, 2004));
  });
});
