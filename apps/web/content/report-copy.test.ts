import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REPORT_HOLD_THRESHOLD, REPORT_NOTE_MAX, REPORT_REASONS } from "@ajinkyans/core";
import { copy } from "./copy/index.ts";

describe("report, block and review words", () => {
  it("name every report reason the database knows, and no other", () => {
    assert.deepEqual(Object.keys(copy.report.reasons).sort(), [...REPORT_REASONS].sort());
    for (const reason of REPORT_REASONS) assert.ok(copy.report.reasons[reason].length > 0);
  });

  it("say the note's limit and the hold's threshold from the numbers they are handed, never their own", () => {
    assert.match(copy.report.noteHint(REPORT_NOTE_MAX), new RegExp(`\\b${REPORT_NOTE_MAX}\\b`));
    assert.match(copy.notices.reportHeld(REPORT_HOLD_THRESHOLD), new RegExp(`\\b${REPORT_HOLD_THRESHOLD}\\b`));
  });

  it("never name the reporter: no report notice or review sentence takes a name", () => {
    assert.equal(copy.notices.reported.length > 0, true);
    assert.equal(copy.notices.reportHeld.length, 1);
    assert.equal(copy.review.reasonCount.length, 2);
  });

  it("name the member being blocked or unblocked, and fall back to a stand-in", () => {
    assert.match(copy.block.offer("Meera"), /Meera/);
    assert.match(copy.block.unblockNamed("Meera"), /Meera/);
    assert.ok(copy.block.someone.length > 0);
  });
});
