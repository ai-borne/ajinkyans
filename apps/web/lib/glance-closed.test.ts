import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { glanceClosedCopy } from "./glance-closed.ts";

describe("glance closed copy", () => {
  it("asks for the original link when the browser has no cookie", () => {
    assert.equal(glanceClosedCopy({ hasCookie: false, notice: null }), "Open the link you were sent.");
    assert.equal(glanceClosedCopy({ hasCookie: false, notice: "other" }), "Open the link you were sent.");
  });

  it("keeps the replaced sentence for a stale cookie or a rejected token", () => {
    assert.equal(glanceClosedCopy({ hasCookie: true, notice: null }), "This link is not current.");
    assert.equal(glanceClosedCopy({ hasCookie: false, notice: "replaced" }), "This link is not current.");
  });

  it("uses the limit sentence after too many guesses", () => {
    assert.equal(
      glanceClosedCopy({ hasCookie: false, notice: "limited" }),
      "Too many attempts. Wait and try the link again.",
    );
  });
});
