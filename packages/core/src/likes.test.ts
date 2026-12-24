import { describe, expect, it } from "vitest";
import { fakeCoreClient as fake, plainFailures as failures } from "./fake-core-client";
import { feedPost, photoRow } from "./feed-post-fixture";
import { CARD_LIST_ROOTS, likePhoto, likeViewOf, unlikePhoto, withLikeView } from "./likes";
import { myPhotosOwnerKey } from "./my-photos";
import { photoFiltersKey } from "./queries";

const a = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const b = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";

describe("likeViewOf", () => {
  it("is what the card came with: the count and whether the member liked it", () => {
    expect(likeViewOf({ like_count: 3, liked_by_me: true })).toEqual({ liked: true, count: 3 });
    expect(likeViewOf({ like_count: 0, liked_by_me: false })).toEqual({ liked: false, count: 0 });
  });

  it("knows no count for a card that carries none, and never says liked without being told", () => {
    for (const card of [{}, { like_count: null, liked_by_me: null }, { like_count: undefined }]) {
      expect(likeViewOf(card)).toEqual({ liked: false, count: null });
    }
    expect(likeViewOf({ like_count: 2 })).toEqual({ liked: false, count: 2 });
  });
});

describe("withLikeView", () => {
  const posts = [feedPost([photoRow("first"), photoRow(a, { like_count: 1 })]), feedPost([photoRow(b, { like_count: 4, liked_by_me: true })], { id: "other" })];

  it("puts the view on that one photograph and leaves its neighbours, every other post and the list it was given as they were", () => {
    const changed = withLikeView(posts, a, { liked: true, count: 2 });
    expect(changed[0]!.photos.map((photo) => [photo.id, photo.like_count, photo.liked_by_me])).toEqual([["first", 0, false], [a, 2, true]]);
    expect(changed[1]).toBe(posts[1]);
    expect(posts[0]!.photos[1]).toMatchObject({ like_count: 1, liked_by_me: false });
  });

  it("gives the same list back when the photograph is not in it", () => {
    expect(withLikeView(posts, "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9eff", { liked: true, count: 1 })).toBe(posts);
  });

  it("leaves a photograph that carries no count alone, because there is nothing to correct it from", () => {
    const bare = [feedPost([photoRow(a, { like_count: null as never })])];
    expect(withLikeView(bare, a, { liked: true, count: 1 })).toBe(bare);
    expect(withLikeView(posts, a, { liked: true, count: null })).toBe(posts);
  });
});

describe("CARD_LIST_ROOTS", () => {
  it("are the first part of the keys of the Feed's pages and Me's pages, so a like can reach every page held", () => {
    expect(CARD_LIST_ROOTS).toContain(photoFiltersKey({})[0]);
    expect(CARD_LIST_ROOTS).toContain(myPhotosOwnerKey("someone")[0]);
    expect(CARD_LIST_ROOTS).toHaveLength(2);
  });
});

describe("likePhoto", () => {
  it("sends only the photograph's id, and asks the database to ignore a like that is already there", async () => {
    const database = fake({});
    expect(await likePhoto(database.client, a)).toEqual({ ok: true });
    expect(database.asked).toEqual([
      ["from", "photo_likes"],
      ["upsert", { photo_id: a }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }],
    ]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of failures) expect(await likePhoto(fake(answer).client, a)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("unlikePhoto", () => {
  it("removes by the photograph's id only; the row rules keep it to the member's own like", async () => {
    const database = fake({});
    expect(await unlikePhoto(database.client, a)).toEqual({ ok: true });
    expect(database.asked).toEqual([["from", "photo_likes"], ["delete"], ["eq", "photo_id", a]]);
  });

  it("has failed when the database refuses or the call throws", async () => {
    for (const answer of failures) expect(await unlikePhoto(fake(answer).client, a)).toEqual({ ok: false, reason: "failed" });
  });
});
