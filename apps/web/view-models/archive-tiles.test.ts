import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { THUMB_MAX_EDGE, photoImagePath, photoVersion } from "@ajinkyans/core";
import type { FeedCard } from "@ajinkyans/core/client";
import { placeholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, sharedImages, memberImages } from "./photo-images.ts";
import { CARD_UPDATED_AT as updatedAt, photoCard } from "../screen-test/photo-card.ts";
import { postOf, postsOf } from "../screen-test/photo-post.ts";
import { archiveTiles, tileImageSize } from "./archive-tiles.ts";

const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;

const card = (n: number, over: Partial<FeedCard> = {}) => photoCard(idOf(n), { width: 4000, height: 3000, ...over });
const tileOf = (photo: FeedCard, imagesFor = memberImages) => archiveTiles([postOf([photo])], imagesFor)[0]!;

describe("a tile's sizes", () => {
  it("gets the thumbnail's own width and height, so the page can reserve its box", () => {
    const tile = tileOf(card(1, { width: 4000, height: 3000 }));
    assert.equal(tile.width, THUMB_MAX_EDGE);
    assert.equal(tile.height, (THUMB_MAX_EDGE * 3) / 4);
  });

  it("keeps a portrait photograph portrait", () => {
    const tile = tileOf(card(2, { width: 3000, height: 4000 }));
    assert.deepEqual([tile.width, tile.height], [(THUMB_MAX_EDGE * 3) / 4, THUMB_MAX_EDGE]);
  });

  it("never enlarges a small photograph", () => {
    const tile = tileOf(card(3, { width: 300, height: 200 }));
    assert.deepEqual([tile.width, tile.height], [300, 200]);
  });

  it("has no size, rather than a guessed one, when the photograph's size is not known yet", () => {
    for (const unknown of [{ width: null, height: null }, { width: undefined, height: undefined }, { width: 4000, height: null }, { width: 0, height: 0 }]) {
      const tile = tileOf(card(4, unknown));
      assert.deepEqual([tile.width, tile.height], [null, null], JSON.stringify(unknown));
    }
  });
});

describe("a tile held for review", () => {
  it("knows its photograph is held only when the card says so", () => {
    assert.equal(tileOf(card(7, { held: true })).held, true);
    for (const other of [false, null, undefined]) {
      assert.equal(tileOf(card(8, { held: other })).held, false, String(other));
    }
  });
});

describe("a tile's picture and colour", () => {
  it("loads the versioned thumbnail from a member's archive, and never a larger copy", () => {
    const tile = tileOf(card(5));
    assert.equal(tile.url, photoImagePath(idOf(5), "thumb", photoVersion(updatedAt)));
    assert.doesNotMatch(tile.url ?? "", /master|display/);
  });

  it("loads from the family link's own address when it is given the family link's addresses", () => {
    assert.equal(tileOf(card(6), sharedImages).url, sharedImages(card(6)).thumb);
  });

  it("gets its soft colour from the design tokens, chosen from its id alone", () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      assert.equal(tileOf(card(n)).placeholder, placeholderTone(idOf(n)));
    }
    assert.equal(
      tileOf(card(9, { width: 100, height: 400 })).placeholder,
      tileOf(card(9, { width: 4000, height: 3000 })).placeholder,
    );
  });

  it("carries the photograph itself, so the screen can still name it", () => {
    const { photo } = tileOf(card(10, { uploader_username: "Meera", occasion_note: "The relay team" }));
    assert.deepEqual([photo.id, photo.uploader_username, photo.occasion_note], [idOf(10), "Meera", "The relay team"]);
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

  const posts = postsOf(photos);

  it("keeps the list's own order, one tile per post, neither dropping nor repeating one", () => {
    assert.deepEqual(archiveTiles(posts, memberImages).map((tile) => tile.id), photos.map((photo) => photo.id));
  });

  it("gives every tile its sizes", () => {
    for (const tile of archiveTiles(posts, memberImages)) assert.deepEqual([tile.width, tile.height], [THUMB_MAX_EDGE, 360]);
  });

  it("gives no tiles for no posts", () => {
    assert.deepEqual(archiveTiles([], memberImages), []);
  });
});

describe("the tile of a post of several photographs", () => {
  const post = postOf([card(1), card(2, { held: true }), card(3)], { id: "the post", photo_count: 12 });
  const tiles = archiveTiles([post], memberImages);

  it("is one tile, showing and opening the first photograph, with the count of all of them", () => {
    assert.equal(tiles.length, 1);
    assert.deepEqual([tiles[0]!.id, tiles[0]!.photo.id, tiles[0]!.count, tiles[0]!.post], ["the post", idOf(1), 12, post]);
    assert.equal(tiles[0]!.url, memberImages(card(1)).thumb);
  });

  it("is marked as held when any of them is, not only the one it shows", () => {
    assert.equal(tiles[0]!.held, true);
  });
});

describe("the picture size a tile states", () => {
  it("is the thumbnail's own size when it is known", () => {
    assert.deepEqual(tileImageSize(tileOf(card(1, { width: 3000, height: 4000 }))), { width: 360, height: 480 });
  });

  it("is the four to three thumbnail box when it is not", () => {
    assert.deepEqual(tileImageSize(tileOf(card(1, { width: null, height: null }))), TILE_SIZE);
  });
});
