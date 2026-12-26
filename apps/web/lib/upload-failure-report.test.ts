import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asUploadFailure, refusedUpload, uploadReport } from "./upload-failure.ts";

describe("what is reported of an upload that failed", () => {
  it("is the status, when the server or something on the way answered", () => {
    assert.deepEqual(uploadReport(refusedUpload(503, null)), { area: "upload", step: "answer", status: 503 });
  });

  it("is what was thrown, when there was no answer", () => {
    const broke = new TypeError("Load failed");
    assert.deepEqual(uploadReport(asUploadFailure(broke)), { area: "upload", step: "attempt", error: broke });
  });
});
