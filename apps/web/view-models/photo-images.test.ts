import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { THUMB_MAX_EDGE, glanceImagePath, photoImagePath, photoVersion, sharedImagePath } from "@ajinkyans/core";
import { glanceImages, memberImages, photoFrameModel, sharedImages, TILE_SIZE } from "./photo-images.ts";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";
const version = photoVersion(updatedAt)!;
const changedVersion = photoVersion(changedAt)!;

describe("the pictures a member's archive loads", () => {
  it("loads a tile from the versioned thumbnail address and the open photograph from the versioned display address", () => {
    assert.deepEqual(memberImages({ id, updated_at: updatedAt }), {
      thumb: photoImagePath(id, "thumb", version),
      display: photoImagePath(id, "display", version),
    });
  });

  it("never loads the 4096 pixel original for a tile or the open photograph", () => {
    const images = memberImages({ id, updated_at: updatedAt });
    assert.doesNotMatch(`${images.thumb} ${images.display}`, /master/);
  });

  it("gives a photograph whose files changed a new address for each copy, and keeps the others' addresses", () => {
    const before = memberImages({ id, updated_at: updatedAt });
    const after = memberImages({ id, updated_at: changedAt });
    assert.notEqual(after.thumb, before.thumb);
    assert.notEqual(after.display, before.display);
    assert.equal(after.thumb, photoImagePath(id, "thumb", changedVersion));
    const other = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
    assert.equal(memberImages({ id: other, updated_at: updatedAt }).thumb, photoImagePath(other, "thumb", version));
  });

  it("uses the bare address, which the server checks every time, when the version is not known", () => {
    for (const photo of [{ id }, { id, updated_at: null }, { id, updated_at: "not a time" }]) {
      assert.deepEqual(memberImages(photo), { thumb: photoImagePath(id, "thumb"), display: photoImagePath(id, "display") });
    }
  });

  it("puts nothing but the version in the address, so no token or expiry can ride along", () => {
    const images = memberImages({ id, updated_at: updatedAt });
    assert.doesNotMatch(`${images.thumb}${images.display}`, /X-Amz|token|expires|signature/i);
    assert.match(images.thumb ?? "", /\?v=\d+$/);
  });
});

describe("the pictures a batch family link loads (Phase 11)", () => {
  it("loads a tile and the open photograph from the shared view's own versioned addresses", () => {
    assert.deepEqual(sharedImages({ id, updated_at: updatedAt }), {
      thumb: sharedImagePath(id, "thumb", version),
      display: sharedImagePath(id, "display", version),
    });
    assert.doesNotMatch(`${sharedImages({ id }).display}`, /master|\/api\/v1\/photos\//);
  });
});

describe("the pictures the family link loads", () => {
  it("loads a tile and the open photograph from the family link's own versioned addresses", () => {
    assert.deepEqual(glanceImages({ id, updated_at: updatedAt }), {
      thumb: glanceImagePath(id, "thumb", version),
      display: glanceImagePath(id, "display", version),
    });
  });

  it("has an address for a photograph straight away, with no second request to wait for", () => {
    const images = glanceImages({ id });
    assert.equal(images.thumb, glanceImagePath(id, "thumb"));
    assert.equal(images.display, glanceImagePath(id, "display"));
  });

  it("never asks for the original, and never uses the member's address or a storage address", () => {
    const images = glanceImages({ id, updated_at: updatedAt });
    assert.doesNotMatch(`${images.thumb} ${images.display}`, /master|\/api\/v1\/photos\/|r2\.|X-Amz/);
  });

  it("changes address when the photograph's files change", () => {
    assert.notEqual(glanceImages({ id, updated_at: changedAt }).thumb, glanceImages({ id, updated_at: updatedAt }).thumb);
  });
});

describe("the box a tile reserves", () => {
  it("is four to three and as wide as the thumbnail, so a tile never jumps when its picture loads", () => {
    assert.deepEqual(TILE_SIZE, { width: THUMB_MAX_EDGE, height: (THUMB_MAX_EDGE * 3) / 4 });
    assert.equal(TILE_SIZE.width / TILE_SIZE.height, 4 / 3);
  });
});

describe("the photograph page's picture", () => {
  it("shows the display file, links the original, both versioned, and sizes the picture from the saved master size", () => {
    assert.deepEqual(photoFrameModel({ id, width: 4096, height: 3072, updated_at: updatedAt }), {
      src: photoImagePath(id, "display", version),
      original: photoImagePath(id, "master", version),
      size: { width: 1600, height: 1200 },
    });
  });

  it("uses new addresses for both the picture and the original when the files change", () => {
    const before = photoFrameModel({ id, width: 4096, height: 3072, updated_at: updatedAt });
    const after = photoFrameModel({ id, width: 3072, height: 4096, updated_at: changedAt });
    assert.notEqual(after.src, before.src);
    assert.notEqual(after.original, before.original);
  });

  it("has no size, and so keeps a four to three box, for a photograph saved before sizes were kept", () => {
    assert.equal(photoFrameModel({ id, width: null, height: null, updated_at: null }).size, null);
  });
});

describe("keeping signed links and the original out of the screens", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("loads the archive, the family link, the photograph page and the review list from image addresses, not signed links", () => {
    for (const file of [
      "view-models/use-archive.ts",
      "view-models/use-review.ts",
      "view-models/use-glance.ts",
      "view-models/photo-images.ts",
    ]) {
      assert.doesNotMatch(read(file), /useDisplayUrlMap|fetchDisplayUrls|fetchGlanceUrls|usePhotoUrl|signedGetUrl|signedImages|display-urls|\/urls\?/);
    }
    assert.doesNotMatch(read("components/photo-frame.tsx"), /usePhotoUrl|signedGetUrl|variant="master"/);
    assert.doesNotMatch(read("app/(member)/photo/[id]/page.tsx"), /variant="master"/);
  });

  it("keeps every signed-link route, helper and client in the app deleted", () => {
    for (const gone of [
      "app/api/v1/photos/[id]/urls/route.ts",
      "app/api/v1/photos/display-urls/route.ts",
      "app/api/v1/glance/display-urls/route.ts",
      "lib/display-urls.ts",
      "lib/display-urls.test.ts",
      "view-models/use-display-urls.ts",
      "view-models/use-photo-frame.ts",
    ]) {
      assert.throws(() => read(gone), /ENOENT/, gone);
    }
  });

  it("has no code left that signs a storage address", () => {
    assert.doesNotMatch(read("lib/r2.ts"), /signedGetUrl|signQuery|X-Amz-Expires/);
    assert.doesNotMatch(read("content/api.ts"), /signedUrls/);
  });
});
