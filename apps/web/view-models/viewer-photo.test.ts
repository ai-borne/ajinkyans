import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoImagePath, photoVersion } from "@ajinkyans/core";
import { cardId, photoCard, CARD_UPDATED_AT } from "../screen-test/photo-card.ts";
import { memberImages, sharedImages } from "./photo-images.ts";
import { memberViewerPhoto, viewerPhoto } from "./viewer-photo.ts";

const card = photoCard(cardId(1), { width: 4000, height: 3000 });

describe("a photograph in the viewer", () => {
  it("has the thumbnail to show at once, the screen-size copy to sharpen into, and its shape", () => {
    const photo = memberViewerPhoto(card, memberImages);
    assert.deepEqual([photo.id, photo.thumb, photo.display], [card.id, memberImages(card).thumb, memberImages(card).display]);
    assert.equal(photo.size!.width / photo.size!.height, 4 / 3);
    assert.equal(memberViewerPhoto({ ...card, width: null, height: null }, memberImages).size, null);
  });

  it("names a member's full-size copy at its version, without the link: the server checks each one itself", () => {
    const link = { by: "22222222-2222-4222-8222-222222222222", until: 1797588900, signature: "a".repeat(64) };
    assert.equal(memberViewerPhoto({ ...card, link }, memberImages).fullSize, photoImagePath(card.id, "master", photoVersion(CARD_UPDATED_AT)));
  });

  it("has no full-size copy for a family visitor, who may never load one", () => {
    const photo = viewerPhoto(card, sharedImages);
    assert.equal(photo.fullSize, null);
    assert.doesNotMatch(JSON.stringify(photo), /master/);
  });
});
