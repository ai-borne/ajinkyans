import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAPTURE_DAY_FIELD, PHOTO_IMAGE_VARIANTS } from "@ajinkyans/core";
import { uploadFormData } from "./upload-form-data.ts";

const blob = (size: number) => new Blob([new Uint8Array(size)], { type: "image/jpeg" });
const details = { batchYear: "2001", house: "karve", occasion: "sports", occasionNote: "after the match", schoolNumbers: "1204, 1188" };
const input = {
  name: "a.heic",
  photo: { copies: { master: blob(3), display: blob(2), thumb: blob(1) }, captureDay: "1998-06-21" },
  details,
  uploadKey: "key",
  post: { postKey: "post key", position: "2" },
  token: "token",
};

describe("the form one photograph is sent as", () => {
  it("holds the three copies under the names they are stored by, the day, the details, the post, the key and the bot check", () => {
    const form = uploadFormData(input);
    assert.deepEqual(PHOTO_IMAGE_VARIANTS.map((name) => (form.get(name) as File).size), [1, 2, 3]);
    assert.equal(form.get(CAPTURE_DAY_FIELD), "1998-06-21");
    for (const [name, value] of Object.entries({ ...details, ...input.post })) assert.equal(form.get(name), value);
    assert.equal(form.get("uploadKey"), "key");
    assert.equal(form.get("turnstileToken"), "token");
  });

  it("holds nothing else, so the original file can never slip in", () => {
    const names = [...new Set(uploadFormData(input).keys())].sort();
    assert.deepEqual(names, [...PHOTO_IMAGE_VARIANTS, CAPTURE_DAY_FIELD, ...Object.keys(details), "postKey", "position", "uploadKey", "turnstileToken"].sort());
  });

  it("leaves the day out when it is not known", () => {
    assert.equal(uploadFormData({ ...input, photo: { ...input.photo, captureDay: null } }).get(CAPTURE_DAY_FIELD), null);
  });
});
