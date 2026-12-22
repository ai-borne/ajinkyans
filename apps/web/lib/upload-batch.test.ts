import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { YEAR_MIN, yearMax } from "@ajinkyans/core";
import { uploadBatchPrefill } from "./upload-batch.ts";

const now = new Date("2026-06-01T00:00:00Z");

describe("upload batch prefill", () => {
  it("returns a year inside the batch bounds and ignores everything else", () => {
    assert.equal(uploadBatchPrefill("1978", now), 1978);
    assert.equal(uploadBatchPrefill("nope", now), null);
    assert.equal(uploadBatchPrefill("", now), null);
    assert.equal(uploadBatchPrefill("1960", now), null);
    assert.equal(uploadBatchPrefill(String(yearMax(now) + 1), now), null);
    assert.equal(uploadBatchPrefill(String(YEAR_MIN), now), YEAR_MIN);
    assert.equal(uploadBatchPrefill(String(yearMax(now)), now), yearMax(now));
    assert.equal(uploadBatchPrefill("1978.5", now), null);
    assert.equal(uploadBatchPrefill(undefined, now), null);
  });
});

describe("upload batch boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("treats the batch query as a hint and leaves year validation on the upload route", () => {
    // The upload form lives in Me's sheet. Me reads the batch through lib/upload-entry.ts, which checks the year.
    const page = readFileSync(join(root, "app/(member)/me/page.tsx"), "utf8");
    assert.match(page, /addRequest\(/);
    assert.match(page, /batchYear=\{add\.batchYear\}/);
    const entry = readFileSync(join(root, "lib/upload-entry.ts"), "utf8");
    assert.match(entry, /uploadBatchPrefill\(/);
    // The query gives at most a batch year: the school number on Me's cards is the signed-in member's own.
    assert.doesNotMatch(entry, /school/i);
    // Me's cards come from the database with their own uploader's name, so the page hands over only the member's id.
    assert.match(page, /owner=\{\{ id: profile\.id \}\}/);
    assert.doesNotMatch(page, /school_number|schoolNumber/);
    assert.doesNotMatch(page, /YEAR_MIN/);

    const form = readFileSync(join(root, "components/upload-form.tsx"), "utf8");
    assert.match(form, /<UploadDetails batchYear=\{batchYear\}/);
    const details = readFileSync(join(root, "components/upload-details.tsx"), "utf8");
    assert.match(details, /key=\{batchYear \?\? "empty"\}/);
    assert.match(details, /defaultValue=\{batchYear \?\? ""\}/);

    const batch = readFileSync(join(root, "app/(member)/batch/[year]/page.tsx"), "utf8");
    assert.match(batch, /uploadBatchPrefill\(/);
    assert.doesNotMatch(batch, /YEAR_MIN/);

    const route = readFileSync(join(root, "app/api/v1/uploads/route.ts"), "utf8");
    assert.match(route, /verifyTurnstile\(/);
    assert.match(readFileSync(join(root, "lib/upload-photo.ts"), "utf8"), /assessUpload\(/);
    const gate = readFileSync(join(root, "lib/upload-gate.ts"), "utf8");
    assert.match(gate, /createUploadFieldsSchema/);
  });
});
