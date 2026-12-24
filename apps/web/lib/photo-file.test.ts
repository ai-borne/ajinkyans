import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { SHARED_PHOTO_VARIANT, loadPhotoFile } from "./photo-file.ts";

// Sharing a photograph sends the photograph itself: the screen-size copy, read with the member's own session. Never the
// original, and never a link into the archive.
const id = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const updatedAt = "2026-12-01T00:00:00Z";
const photo = { photoId: id, updatedAt };

function fetcher(answer: () => Promise<Response>) {
  const calls: { path: string; init: RequestInit | undefined }[] = [];
  const fetch = (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return answer();
  };
  return { fetch, calls };
}

const picture = (type: string, status = 200) => async () => new Response(new Uint8Array([1, 2, 3]), { status, headers: { "content-type": type } });

describe("the photograph's file for sharing", () => {
  it("is the screen-size copy at the address the viewer opened, so a copy already on the device is sent and nothing is downloaded; never the original, read with the member's session", async () => {
    assert.equal(SHARED_PHOTO_VARIANT, "display");
    const { fetch, calls } = fetcher(picture("image/webp"));
    const file = await loadPhotoFile(photo, fetch);
    assert.ok(file);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.path, photoImagePath(id, "display", photoVersion(updatedAt)));
    assert.doesNotMatch(calls[0]?.path ?? "", /master/);
    assert.equal(calls[0]?.init?.credentials, "include");
  });

  it("is named from the content file, with the ending its type calls for", async () => {
    const webp = await loadPhotoFile(photo, fetcher(picture("image/webp")).fetch);
    assert.equal(webp?.name, `${copy.share.photoFileName}.webp`);
    assert.equal(webp?.type, "image/webp");
    const jpeg = await loadPhotoFile(photo, fetcher(picture("image/jpeg")).fetch);
    assert.equal(jpeg?.name, `${copy.share.photoFileName}.jpg`);
    assert.equal(jpeg?.size, 3);
  });

  it("is nothing when the id is not an id, the server refuses, or the answer is not a picture we serve", async () => {
    const asked = fetcher(picture("image/webp"));
    for (const bad of ["", "../master", `${id}/../../x`]) assert.equal(await loadPhotoFile({ photoId: bad, updatedAt }, asked.fetch), null);
    assert.equal(asked.calls.length, 0);
    for (const answer of [picture("image/webp", 404), picture("text/html"), picture("image/svg+xml"), async () => Promise.reject(new TypeError("offline"))]) {
      assert.equal(await loadPhotoFile(photo, fetcher(answer).fetch), null);
    }
  });
});
