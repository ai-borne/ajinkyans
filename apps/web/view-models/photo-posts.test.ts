import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardId, photoCard } from "../screen-test/photo-card.ts";
import { archiveTiles } from "./archive-tiles.ts";
import { TILE_SIZE, memberImages, sharedImages } from "./photo-images.ts";
import { photoPosts } from "./photo-posts.ts";

const photos = [photoCard(cardId(1), { width: 1800, height: 2400 }), photoCard(cardId(2)), photoCard(cardId(3), { held: true })];
const posts = (imagesFor = memberImages) => photoPosts(archiveTiles(photos, imagesFor), imagesFor);

describe("the photographs shown whole, one card after another", () => {
  it("hold one photograph each for now, as a list, in the order the photographs came", () => {
    assert.deepEqual(posts().map((post) => post.photos.map(({ id }) => id)), photos.map(({ id }) => [id]));
    assert.deepEqual(posts().map(({ id }) => id), photos.map(({ id }) => id));
  });

  it("show the screen-size copy, from the list's own addresses, and never the original", () => {
    for (const imagesFor of [memberImages, sharedImages]) {
      for (const [index, { photos: [photo] }] of posts(imagesFor).entries()) {
        assert.equal(photo!.url, imagesFor(photos[index]!).display);
        assert.doesNotMatch(photo!.url!, /master/);
      }
    }
  });

  it("know each picture's shape before it has come, or take it to be four to three", () => {
    const [upright, unknown] = posts().map((post) => post.photos[0]!.size);
    assert.equal(upright!.width / upright!.height, 1800 / 2400);
    assert.deepEqual(unknown, TILE_SIZE);
  });

  it("carry the soft colour and whether it is held over from the tile, so both layouts agree", () => {
    const tiles = archiveTiles(photos, memberImages);
    assert.deepEqual(posts().map((post) => post.photos[0]!.placeholder), tiles.map((tile) => tile.placeholder));
    assert.deepEqual(posts().map((post) => post.photos[0]!.held), [false, false, true]);
  });
});
