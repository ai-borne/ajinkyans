import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diagnostics } from "../content/diagnostics.ts";
import { describeFailure, reportModerationFailure } from "./moderation-log.ts";

function captured() {
  const lines: string[] = [];
  return { lines, sink: (line: string) => void lines.push(line) };
}

describe("describing a photo-check failure", () => {
  it("keeps the error type and a short reason", () => {
    const failure = describeFailure(new TypeError("model down"));
    assert.deepEqual(failure, { errorType: "TypeError", reason: "model down" });
  });

  it("removes web addresses, emails, secrets, phone numbers and long encoded blobs from the reason", () => {
    const blob = btoa(String.fromCharCode(...Array.from({ length: 90 }, (_, index) => index + 30)));
    const message = [
      "fetch to https://api.example.com/run?key=abc123 failed",
      "for mail.person@example.com",
      "Authorization: Bearer sk-live-1234567890abcdef",
      "token=hunter2hunter2",
      "call 9876543210",
      blob,
    ].join(" ");
    const { reason } = describeFailure(new Error(message));
    for (const leaked of ["api.example.com", "abc123", "mail.person", "sk-live", "hunter2", "9876543210", blob.slice(0, 30)]) {
      assert.equal(reason.includes(leaked), false, leaked);
    }
    assert.equal(reason.includes(diagnostics.redacted), true);
  });

  it("keeps plain words that only mention a token or key", () => {
    assert.equal(describeFailure(new Error("token expired")).reason, "token expired");
    assert.equal(describeFailure(new Error("quota exceeded")).reason, "quota exceeded");
  });

  it("caps the reason length after cleaning it", () => {
    const { reason } = describeFailure(new Error("slow ".repeat(500)));
    assert.ok(reason.length <= diagnostics.maxReasonLength);
  });

  it("never prints a thrown object, only a fixed label", () => {
    assert.deepEqual(describeFailure({ photo: "secret" }), {
      errorType: diagnostics.notAnError,
      reason: diagnostics.noReason,
    });
    assert.deepEqual(describeFailure(undefined), { errorType: diagnostics.notAnError, reason: diagnostics.noReason });
  });

  it("reads a thrown text as the reason", () => {
    assert.deepEqual(describeFailure("quota used"), { errorType: diagnostics.notAnError, reason: "quota used" });
  });

  it("ignores an error name that could carry extra text", () => {
    const odd = new Error("x");
    odd.name = "Bad\nname with spaces https://x.test";
    assert.equal(describeFailure(odd).errorType, diagnostics.unknownType);
  });
});

describe("writing the failure note", () => {
  it("writes one line holding only the step, error type and reason", () => {
    const { lines, sink } = captured();
    reportModerationFailure("ai_call", new Error("model down"), sink);
    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0] ?? "");
    assert.deepEqual(Object.keys(entry).sort(), ["errorType", "event", "reason", "step"]);
    assert.equal(entry.event, diagnostics.event);
    assert.equal(entry.step, "ai_call");
    assert.equal(entry.errorType, "Error");
    assert.equal(entry.reason, "model down");
  });

  it("keeps new lines in a message from making a second log line", () => {
    const { lines, sink } = captured();
    reportModerationFailure("ai_call", new Error("one\n{\"event\":\"forged\"}"), sink);
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.includes("\n"), false);
  });

  it("notes a failure that has no error, such as a missing AI connection", () => {
    const { lines, sink } = captured();
    reportModerationFailure("binding", undefined, sink);
    const entry = JSON.parse(lines[0] ?? "");
    assert.equal(entry.step, "binding");
    assert.equal(entry.errorType, diagnostics.notAnError);
  });

  it("never lets the logger itself break the photo check", () => {
    assert.doesNotThrow(() =>
      reportModerationFailure("ai_call", new Error("x"), () => {
        throw new Error("log full");
      }),
    );
  });
});
