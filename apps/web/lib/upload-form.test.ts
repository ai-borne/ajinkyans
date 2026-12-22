import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_COPY_BYTES, MAX_UPLOAD_REQUEST_BYTES, PHOTO_IMAGE_VARIANTS, UPLOAD_COPY_TYPE } from "@ajinkyans/core";
import { apiErrors } from "../content/api.ts";
import { readUploadCopies, readUploadForm } from "./upload-form.ts";

const address = "https://example.test/api/v1/uploads";

function post(body: BodyInit, headers: Record<string, string> = {}) {
  return new Request(address, { method: "POST", body, headers, duplex: "half" } as RequestInit);
}

function copiesForm(change: Partial<Record<string, Blob | null>> = {}) {
  const form = new FormData();
  for (const name of PHOTO_IMAGE_VARIANTS) {
    const file = name in change ? change[name] : new Blob(["x"], { type: UPLOAD_COPY_TYPE });
    if (file) form.set(name, file, "a.jpg");
  }
  return form;
}

describe("reading an upload's form", () => {
  it("reads a form with or without a stated length", async () => {
    const form = copiesForm();
    form.set("house", "karve");
    const plain = await readUploadForm(post(form));
    assert.ok(plain.ok && plain.form.get("house") === "karve");
    const again = post(form);
    const bytes = await again.clone().arrayBuffer();
    const stated = await readUploadForm(post(bytes, { "content-type": again.headers.get("content-type")!, "content-length": String(bytes.byteLength) }));
    assert.ok(stated.ok && stated.form.get("house") === "karve");
  });

  it("refuses a stated length over the limit without reading the body", async () => {
    const request = post(copiesForm(), { "content-length": String(MAX_UPLOAD_REQUEST_BYTES + 1) });
    assert.deepEqual(await readUploadForm(request), { ok: false, status: 413, error: apiErrors.tooLarge });
    assert.equal(request.bodyUsed, false);
  });

  it("stops reading a body that gives no length once it passes the limit", async () => {
    const piece = new Uint8Array(1024 * 1024);
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += piece.byteLength;
        controller.enqueue(piece);
      },
    });
    const result = await readUploadForm(post(endless, { "content-type": "multipart/form-data; boundary=x" }));
    assert.equal(result.ok, false);
    assert.ok(sent < MAX_UPLOAD_REQUEST_BYTES + 5 * piece.byteLength, `${sent} bytes were read`);
  });

  it("refuses a body that is not a form", async () => {
    assert.deepEqual(await readUploadForm(post("words")), { ok: false, status: 400, error: apiErrors.outdatedPage });
  });
});

describe("reading the three copies", () => {
  it("returns each copy's bytes under its own name", async () => {
    const read = await readUploadCopies(copiesForm());
    assert.ok(read.ok);
    assert.deepEqual(Object.keys(read.copies), [...PHOTO_IMAGE_VARIANTS]);
  });

  it("asks a page that sends no copy, or words in place of one, to reload", async () => {
    assert.deepEqual(await readUploadCopies(copiesForm({ thumb: null })), { ok: false, status: 400, error: apiErrors.outdatedPage });
    const words = copiesForm({ master: null });
    words.set("master", "words");
    assert.deepEqual(await readUploadCopies(words), { ok: false, status: 400, error: apiErrors.outdatedPage });
  });

  it("refuses a copy over its own limit, and any type but a JPEG", async () => {
    const big = new Blob([new Uint8Array(MAX_COPY_BYTES.thumb + 1)], { type: UPLOAD_COPY_TYPE });
    assert.deepEqual(await readUploadCopies(copiesForm({ thumb: big })), { ok: false, status: 400, error: apiErrors.tooLarge });
    for (const type of ["image/svg+xml", "image/png", ""]) {
      assert.deepEqual(await readUploadCopies(copiesForm({ display: new Blob(["x"], { type }) })), { ok: false, status: 400, error: apiErrors.badImage });
    }
  });
});
