import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { THUMB_MAX_EDGE, photoImagePath, photoVersion, type PhotoCard } from "@ajinkyans/core";
import { placeholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, sharedImages, memberImages } from "./photo-images.ts";
import { archiveTileModel, archiveTiles, tileImageSize } from "./archive-tiles.ts";

const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;

function card(n: number, over: Partial<PhotoCard> = {}): PhotoCard {
  return {
    id: idOf(n),
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: [],
    updated_at: updatedAt,
    width: 4000,
    height: 3000,
    ...over,
  };
}

describe("a tile's sizes", () => {
  it("gets the thumbnail's own width and height, so the page can reserve its box", () => {
    const tile = archiveTileModel(card(1, { width: 4000, height: 3000 }), memberImages);
    assert.equal(tile.width, THUMB_MAX_EDGE);
    assert.equal(tile.height, (THUMB_MAX_EDGE * 3) / 4);
  });

  it("keeps a portrait photograph portrait", () => {
    const tile = archiveTileModel(card(2, { width: 3000, height: 4000 }), memberImages);
    assert.deepEqual([tile.width, tile.height], [(THUMB_MAX_EDGE * 3) / 4, THUMB_MAX_EDGE]);
  });

  it("never enlarges a small photograph", () => {
    const tile = archiveTileModel(card(3, { width: 300, height: 200 }), memberImages);
    assert.deepEqual([tile.width, tile.height], [300, 200]);
  });

  it("has no size, rather than a guessed one, when the photograph's size is not known yet", () => {
    for (const unknown of [{ width: null, height: null }, { width: undefined, height: undefined }, { width: 4000, height: null }, { width: 0, height: 0 }]) {
      const tile = archiveTileModel(card(4, unknown), memberImages);
      assert.deepEqual([tile.width, tile.height], [null, null], JSON.stringify(unknown));
    }
  });
});

describe("a tile held for review", () => {
  it("knows its photograph is held only when the card says so", () => {
    assert.equal(archiveTileModel(card(7, { held: true }), memberImages).held, true);
    for (const other of [false, null, undefined]) {
      assert.equal(archiveTileModel(card(8, { held: other }), memberImages).held, false, String(other));
    }
  });
});

describe("a tile's picture and colour", () => {
  it("loads the versioned thumbnail from a member's archive, and never a larger copy", () => {
    const tile = archiveTileModel(card(5), memberImages);
    assert.equal(tile.url, photoImagePath(idOf(5), "thumb", photoVersion(updatedAt)));
    assert.doesNotMatch(tile.url ?? "", /master|display/);
  });

  it("loads from the family link's own address when it is given the family link's addresses", () => {
    assert.equal(archiveTileModel(card(6), sharedImages).url, sharedImages(card(6)).thumb);
  });

  it("gets its soft colour from the design tokens, chosen from its id alone", () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      assert.equal(archiveTileModel(card(n), memberImages).placeholder, placeholderTone(idOf(n)));
    }
    assert.equal(
      archiveTileModel(card(9, { width: 100, height: 400 }), memberImages).placeholder,
      archiveTileModel(card(9, { width: 4000, height: 3000 }), memberImages).placeholder,
    );
  });

  it("carries the photograph itself, so the screen can still name it", () => {
    const photo = card(10);
    assert.equal(archiveTileModel(photo, memberImages).photo, photo);
    assert.equal(archiveTileModel(photo, memberImages).id, photo.id);
  });
});

describe("the archive's tiles", () => {
  const photos = [
    card(1, { capture_on: "2001-05-01" }),
    card(2, { capture_on: "2001-02-01" }),
    card(3, { capture_on: "1998-06-21" }),
    card(4, { capture_on: null }),
    card(5, { capture_on: "1998-01-01" }),
  ];

  it("keeps the list's own order, one tile per photograph, neither dropping nor repeating one", () => {
    assert.deepEqual(archiveTiles(photos, memberImages).map((tile) => tile.id), photos.map((photo) => photo.id));
  });

  it("gives every tile its sizes", () => {
    for (const tile of archiveTiles(photos, memberImages)) assert.deepEqual([tile.width, tile.height], [THUMB_MAX_EDGE, 360]);
  });

  it("gives no tiles for no photographs", () => {
    assert.deepEqual(archiveTiles([], memberImages), []);
  });
});

describe("the picture size a tile states", () => {
  it("is the thumbnail's own size when it is known", () => {
    assert.deepEqual(tileImageSize(archiveTileModel(card(1, { width: 3000, height: 4000 }), memberImages)), { width: 360, height: 480 });
  });

  it("is the four to three thumbnail box when it is not", () => {
    assert.deepEqual(tileImageSize(archiveTileModel(card(1, { width: null, height: null }), memberImages)), TILE_SIZE);
  });
});
