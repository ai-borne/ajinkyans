import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { linkEndsInWords } from "./share-expiry.ts";

// When a family link ends, in the member's own time, with month names from the content file so every browser says the
// same: "Ends 23 Dec 2026, 14:05".
describe("link end in words", () => {
  it("names the day, the month from the content file, the year and the 24-hour time, in local time", () => {
    const end = new Date(2026, 11, 23, 14, 5);
    assert.equal(linkEndsInWords(end.toISOString()), copy.shared.ends(`23 ${copy.dates.months[11]} 2026, 14:05`));
    assert.equal(linkEndsInWords(new Date(2027, 0, 2, 9, 0).toISOString()), copy.shared.ends(`2 ${copy.dates.months[0]} 2027, 09:00`));
  });

  it("says nothing it cannot know: an unreadable time gives the content file's plain sentence", () => {
    for (const bad of ["", "soon", "2026-13-45T99:00:00Z"]) assert.equal(linkEndsInWords(bad), copy.shared.endsUnknown(SHARE_LINK_HOURS), bad);
  });
});
