import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanDiagnosticEvent, safeCode, type DiagnosticStep } from "@ajinkyans/core/diagnostics";
import { HeicFailure, heicReport, type HeicFailureReason } from "./heic-failure.ts";

describe("what is reported about a HEIC that was not opened", () => {
  for (const [reason, code] of [["notLoaded", "heic_not_loaded"], ["crashed", "heic_crashed"], ["timedOut", "heic_timed_out"], ["unreadable", "heic_unreadable"]] as const) {
    it(`is that it was "${code}", which passes the rules for a report whole`, () => {
      const report = heicReport(new HeicFailure(reason));
      assert.deepEqual(report, { area: "upload", step: "heic", code });
      assert.equal(safeCode(code), code);
      const sent = cleanDiagnosticEvent({
        event_id: "1", timestamp: 1, platform: "javascript", level: "error", release: "local",
        tags: { area: "upload", side: "browser", step: "heic" satisfies DiagnosticStep, code },
        exception: { values: [{ type: "UploadError" }] },
      });
      assert.deepEqual(sent.tags, { area: "upload", side: "browser", step: "heic", code });
    });
  }

  it("is nothing for one that is only too big, which is no fault of the app", () => {
    assert.equal(heicReport(new HeicFailure("tooLarge" satisfies HeicFailureReason)), null);
  });
});
