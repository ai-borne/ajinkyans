import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { THUMB_MAX_EDGE, photoImagePath } from "@ajinkyans/core";
import { memberImages, photoFrameModel, signedImages, TILE_SIZE } from "./photo-images.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

describe("the pictures a member's archive loads", () => {
  it("loads a tile from the thumbnail address and the open photograph from the display address", () => {
    assert.deepEqual(memberImages(id), {
      thumb: photoImagePath(id, "thumb"),
      display: photoImagePath(id, "display"),
    });
  });

  it("never loads the 4096 pixel original for a tile or the open photograph", () => {
    const images = memberImages(id);
    assert.doesNotMatch(`${images.thumb} ${images.display}`, /master/);
  });

  it("uses addresses with nothing in them that changes, so each file is kept by the browser", () => {
    const images = memberImages(id);
    assert.doesNotMatch(`${images.thumb}${images.display}`, /[?&=]|X-Amz|token|expires/i);
  });
});

describe("the pictures the family link loads", () => {
  it("uses the one signed display address for the tile and the open photograph", () => {
    const imagesFor = signedImages({ [id]: "https://signed.example/a" });
    assert.deepEqual(imagesFor(id), { thumb: "https://signed.example/a", display: "https://signed.example/a" });
  });

  it("has no picture yet for a photograph whose address has not arrived", () => {
    assert.deepEqual(signedImages({})(id), { thumb: null, display: null });
  });
});

describe("the box a tile reserves", () => {
  it("is four to three and as wide as the thumbnail, so a tile never jumps when its picture loads", () => {
    assert.deepEqual(TILE_SIZE, { width: THUMB_MAX_EDGE, height: (THUMB_MAX_EDGE * 3) / 4 });
    assert.equal(TILE_SIZE.width / TILE_SIZE.height, 4 / 3);
  });
});

describe("the photograph page's picture", () => {
  it("shows the display file, links the original, and sizes the picture from the saved master size", () => {
    assert.deepEqual(photoFrameModel({ id, width: 4096, height: 3072 }), {
      src: photoImagePath(id, "display"),
      original: photoImagePath(id, "master"),
      size: { width: 1600, height: 1200 },
    });
  });

  it("has no size, and so keeps a four to three box, for a photograph saved before sizes were kept", () => {
    assert.equal(photoFrameModel({ id, width: null, height: null }).size, null);
  });
});

describe("keeping signed links and the original out of the screens", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("loads the archive, the photograph page and the review list from image addresses, not signed links", () => {
    for (const file of ["view-models/use-archive.ts", "view-models/use-review.ts", "view-models/photo-images.ts"]) {
      assert.doesNotMatch(read(file), /useDisplayUrlMap|fetchDisplayUrls|usePhotoUrl|signedGetUrl|display-urls|\/urls\?/);
    }
    assert.doesNotMatch(read("components/photo-frame.tsx"), /usePhotoUrl|signedGetUrl|variant="master"/);
    assert.doesNotMatch(read("app/photo/[id]/page.tsx"), /variant="master"/);
  });

  it("keeps the member signed-link routes and their client code out of the app", () => {
    for (const gone of [
      "app/api/v1/photos/[id]/urls/route.ts",
      "app/api/v1/photos/display-urls/route.ts",
      "view-models/use-display-urls.ts",
      "view-models/use-photo-frame.ts",
    ]) {
      assert.throws(() => read(gone), /ENOENT/, gone);
    }
  });
});
