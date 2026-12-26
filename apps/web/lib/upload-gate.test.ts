import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_COPY_BYTES, MAX_TAGS_PER_PHOTO, OCCASION_NOTE_MAX, UPLOAD_BURST_LIMIT, cleanJpeg, schemaMessages } from "@ajinkyans/core";
import { apiErrors } from "../content/api.ts";
import { quarterFile, withExifOrientation } from "./image-fixtures.ts";
import { REFUSAL } from "./upload-failure.ts";
import { assessUpload, savedUploadError } from "./upload-gate.ts";

const now = new Date("2026-06-01T00:00:00Z");
const picture = quarterFile(64, 48, "jpeg");
const copies = { master: picture, display: picture, thumb: picture };

const details = {
  captureYear: 1998,
  batchYear: 2002,
  house: "karve",
  occasion: "reunion",
  occasionNote: null as string | null,
  schoolNumbers: ["1204"],
};

type Input = Parameters<typeof assessUpload>[0];
function assess({ fields, ...rest }: Partial<Omit<Input, "fields">> & { fields?: Partial<typeof details> } = {}) {
  return assessUpload({ profileStatus: "vouched", copies, now, ...rest, fields: { ...details, ...fields } });
}

describe("upload gate", () => {
  it("accepts a vouched member's three copies with valid details, and gives back the master's size", () => {
    const decision = assess();
    assert.ok(decision.ok);
    assert.deepEqual(decision.fields.schoolNumbers, ["1204"]);
    assert.deepEqual([decision.width, decision.height], [64, 48]);
  });

  it("gives back cleaned bytes to store, never the bytes that were sent", () => {
    const tagged = withExifOrientation(picture, 6);
    const decision = assess({ copies: { ...copies, master: tagged } });
    assert.ok(decision.ok);
    assert.deepEqual(decision.copies.master, cleanJpeg(picture)!.bytes);
  });

  it("admits a pending member only while vouching is suppressed", () => {
    assert.equal(assess({ profileStatus: "pending", vouchingEnabled: false }).ok, true);
    assert.deepEqual(assess({ profileStatus: "pending", vouchingEnabled: true }), { ok: false, status: 403, error: apiErrors.vouchRequired });
  });

  it("says nothing about the files to a member who may not upload", () => {
    const svg = new TextEncoder().encode("<svg></svg>");
    const refused = assess({ profileStatus: "pending", vouchingEnabled: true, copies: { ...copies, master: svg } });
    assert.deepEqual(refused, { ok: false, status: 403, error: apiErrors.vouchRequired });
  });

  it("accepts a caption on every occasion", () => {
    assert.equal(assess({ fields: { occasion: "sports", occasionNote: "after the match" } }).ok, true);
  });

  it("accepts the last upload the burst limit allows and rejects the next", () => {
    assert.equal(assess({ recentUploads: UPLOAD_BURST_LIMIT - 1 }).ok, true);
    assert.deepEqual(assess({ recentUploads: UPLOAD_BURST_LIMIT }), { ok: false, status: 429, error: apiErrors.burst });
  });

  it("refuses an SVG or any other type, sizes that do not belong together, and too many bytes, in any copy", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of ["master", "display", "thumb"] as const) {
      for (const bad of [svg, png, quarterFile(48, 64, "jpeg"), new Uint8Array(0)]) {
        assert.deepEqual(assess({ copies: { ...copies, [name]: bad } }), { ok: false, status: 400, error: apiErrors.badImage }, name);
      }
      const large = new Uint8Array(MAX_COPY_BYTES[name] + 1);
      assert.deepEqual(assess({ copies: { ...copies, [name]: large } }), { ok: false, status: 400, error: apiErrors.tooLarge }, name);
    }
  });

  it("replaces a database error with copy and keeps the file out of the message", () => {
    const saved = savedUploadError("23514", "photos_occasion_note violates check on secret.jpg");
    assert.deepEqual(saved, { status: 400, error: apiErrors.saveFailed });
    assert.equal(saved.error.includes("secret"), false);
    assert.deepEqual(savedUploadError("P4290", "upload burst limit reached"), { status: 429, error: apiErrors.burst });
    assert.deepEqual(savedUploadError("P4291", "post is full"), { status: 400, error: apiErrors.postFull });
    assert.deepEqual(savedUploadError("P4293", "upload check needed"), { status: 429, error: apiErrors.uploadNeedsCheck, reason: REFUSAL.botCheck });
  });

  it("says that trying again may help when the database had trouble, and that it will not when a rule refused the row", () => {
    // No code is a call that never reached the database; the others are its own trouble, a timeout and a restart among them.
    for (const code of [undefined, "", "XX000", "57014", "57P01", "53300", "08006", "40001", "PGRST002"]) {
      assert.deepEqual(savedUploadError(code, "detail"), { status: 503, error: apiErrors.saveFailed }, String(code));
    }
    for (const code of ["22001", "23514", "42501", "P0001"]) assert.equal(savedUploadError(code, "detail").status, 400, code);
  });

  it("tells a member in plain words when a photograph has too many tags or a caption that is too long, and marks it as theirs to correct", () => {
    const tags = Array.from({ length: MAX_TAGS_PER_PHOTO + 1 }, (_, index) => String(1000 + index));
    assert.deepEqual(assess({ fields: { schoolNumbers: tags } }), { ok: false, status: 400, error: schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO), reason: REFUSAL.details });
    const note = "a".repeat(OCCASION_NOTE_MAX + 1);
    assert.deepEqual(assess({ fields: { occasionNote: note } }), { ok: false, status: 400, error: schemaMessages.textTooLong(OCCASION_NOTE_MAX), reason: REFUSAL.details });
  });

  it("refuses a request with a huge list of school numbers quickly and with one short message", () => {
    const flood = Array.from({ length: 200_000 }, () => "xx");
    const started = performance.now();
    const decision = assess({ fields: { schoolNumbers: flood } });
    assert.ok(!decision.ok);
    assert.equal(decision.status, 400);
    assert.ok(decision.error.length < 200);
    assert.ok(performance.now() - started < 2000);
  });
});
