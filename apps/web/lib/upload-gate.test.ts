import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_TAGS_PER_PHOTO, MAX_UPLOAD_BYTES, OCCASION_NOTE_MAX, UPLOAD_BURST_LIMIT, schemaMessages } from "@ajinkyans/core";
import { apiErrors } from "../content/api.ts";
import { assessUpload, savedUploadError } from "./upload-gate.ts";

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

  it("accepts a caption on every occasion", () => {
    const note = assessUpload({
      profileStatus: "vouched",
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields({ occasion: "sports", occasionNote: "after the match" }),
      now,
    });
    assert.equal(note.ok, true);
  });

  it("accepts the 40th upload in ten minutes and rejects the 41st", () => {
    const accepted = assessUpload({
      profileStatus: "vouched",
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields(),
      recentUploads: UPLOAD_BURST_LIMIT - 1,
      now,
    });
    assert.equal(accepted.ok, true);

    const rejected = assessUpload({
      profileStatus: "vouched",
      size: jpeg.byteLength,
      bytes: jpeg,
      fields: fields(),
      recentUploads: UPLOAD_BURST_LIMIT,
      now,
    });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.equal(rejected.status, 429);
      assert.equal(rejected.error, apiErrors.burst);
    }
  });

  it("passes JPEG, PNG, and WebP magic bytes and rejects SVG and a spoofed type", () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    for (const bytes of [jpeg, png, webp]) {
      const decision = assessUpload({
        profileStatus: "vouched",
        size: bytes.byteLength,
        bytes,
        contentType: "application/octet-stream",
        fields: fields(),
        now,
      });
      assert.equal(decision.ok, true);
    }

    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const image = assessUpload({
      profileStatus: "vouched",
      size: svg.byteLength,
      bytes: svg,
      contentType: "image/svg+xml",
      fields: fields(),
      now,
    });
    assert.equal(image.ok, false);
    if (!image.ok) assert.equal(image.error, apiErrors.badImage);

    const spoofed = assessUpload({
      profileStatus: "vouched",
      size: png.byteLength,
      bytes: png,
      contentType: "image/jpeg",
      fields: fields(),
      now,
    });
    assert.equal(spoofed.ok, false);
    if (!spoofed.ok) assert.equal(spoofed.error, apiErrors.badImage);
  });

  it("replaces a database error with copy and keeps the file out of the message", () => {
    const saved = savedUploadError("23514", "photos_occasion_note violates check on secret.jpg");
    assert.deepEqual(saved, { status: 400, error: apiErrors.saveFailed });
    assert.equal(saved.error.includes("secret"), false);
    assert.deepEqual(savedUploadError("P4290", "upload burst limit reached"), {
      status: 429,
      error: apiErrors.burst,
    });
  });

  it("refuses a pending member, an SVG, and an oversized file", () => {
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

  });

  it("tells a member in plain words when a photograph has too many tags or a caption that is too long", () => {
    const tags = Array.from({ length: MAX_TAGS_PER_PHOTO + 1 }, (_, index) => String(1000 + index));
    const many = assessUpload({ profileStatus: "vouched", size: jpeg.byteLength, bytes: jpeg, fields: fields({ schoolNumbers: tags }), now });
    assert.deepEqual(many, { ok: false, status: 400, error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO) });

    const note = "a".repeat(OCCASION_NOTE_MAX + 1);
    const long = assessUpload({ profileStatus: "vouched", size: jpeg.byteLength, bytes: jpeg, fields: fields({ occasionNote: note }), now });
    assert.deepEqual(long, { ok: false, status: 400, error: schemaMessages.textTooLong(OCCASION_NOTE_MAX) });
  });

  it("refuses a request with a huge list of school numbers quickly and with one short message", () => {
    const flood = Array.from({ length: 200_000 }, () => "xx");
    const started = performance.now();
    const decision = assessUpload({ profileStatus: "vouched", size: jpeg.byteLength, bytes: jpeg, fields: fields({ schoolNumbers: flood }), now });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.status, 400);
      assert.ok(decision.error.length < 200);
    }
    assert.ok(performance.now() - started < 2000);
  });
});

