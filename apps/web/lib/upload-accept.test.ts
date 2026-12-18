import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UPLOAD_ACCEPT, splitPhotos } from "./upload-accept.ts";

const named = (name: string, type: string) => ({ name, type });

describe("which files count as photographs", () => {
  it("names the same kinds for the file picker and for dropped files", () => {
    assert.equal(UPLOAD_ACCEPT, "image/jpeg,image/png,image/webp,image/heic,image/heif");
  });

  it("keeps JPEG, PNG, WebP and HEIC, by type or, when the device gives no type, by name", () => {
    const files = [
      named("a.jpg", "image/jpeg"),
      named("b.png", "image/png"),
      named("c.webp", "image/webp"),
      named("d.heic", "image/heic"),
      named("e.HEIC", ""),
      named("f.jpeg", ""),
    ];
    const { photos, skipped } = splitPhotos(files);
    assert.equal(photos.length, 6);
    assert.equal(skipped, 0);
  });

  it("skips anything else, and says how many, so a dropped folder, PDF or script is never queued", () => {
    const files = [
      named("a.jpg", "image/jpeg"),
      named("notes.pdf", "application/pdf"),
      named("movie.mp4", "video/mp4"),
      named("logo.svg", "image/svg+xml"),
      named("anim.gif", "image/gif"),
      named("run.sh", ""),
      named("folder", ""),
    ];
    const { photos, skipped } = splitPhotos(files);
    assert.deepEqual(photos.map((file) => file.name), ["a.jpg"]);
    assert.equal(skipped, 6);
  });

  it("does not trust a name over a type: a script named like a photograph by type is left to the server's checks", () => {
    const { photos } = splitPhotos([named("photo.jpg", "text/html")]);
    assert.equal(photos.length, 0);
  });
});
