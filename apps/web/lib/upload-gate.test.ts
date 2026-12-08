import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { apiErrors } from "../content/api.ts";
import { assessUpload } from "./upload-gate.ts";

const now = new Date("2026-06-01T00:00:00Z");
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);

function fields(overrides: Record<string, unknown> = {}) {
  return {
    captureYear: 1998,
    batchYear: 2002,
    house: "karve",
    occasion: "reunion",
    occasionNote: null,
    schoolNumbers: ["1204"],
    ...overrides,
  };
}

describe("upload gate", () => {
  it("accepts a vouched JPEG with valid details", () => {
    const decision = assessUpload({
      profileStatus: "vouched",
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields(),
      now,
    });
    assert.equal(decision.ok, true);
    if (decision.ok) assert.deepEqual(decision.fields.schoolNumbers, ["1204"]);
  });

  it("admits a pending member while vouching is suppressed", () => {
    const pending = assessUpload({
      profileStatus: "pending",
      vouchingEnabled: false,
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields(),
      now,
    });
    assert.equal(pending.ok, true);
  });

  it("refuses a pending member, an SVG, an oversized file, and a note on the wrong occasion", () => {
    const pending = assessUpload({
      profileStatus: "pending",
      vouchingEnabled: true,
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields(),
      now,
    });
    assert.deepEqual(pending, { ok: false, status: 403, error: apiErrors.vouchRequired });

    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const image = assessUpload({ profileStatus: "vouched", size: svg.byteLength, bytes: svg, fields: fields(), now });
    assert.equal(image.ok, false);
    if (!image.ok) assert.equal(image.error, apiErrors.badImage);

    const large = assessUpload({
      profileStatus: "vouched",
      size: MAX_UPLOAD_BYTES + 1,
      bytes: jpeg,
      fields: fields(),
      now,
    });
    assert.equal(large.ok, false);
    if (!large.ok) assert.equal(large.error, apiErrors.tooLarge);

    const note = assessUpload({
      profileStatus: "vouched",
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields({ occasionNote: "after the match" }),
      now,
    });
    assert.equal(note.ok, false);
  });
});
