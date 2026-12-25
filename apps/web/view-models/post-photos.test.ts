import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FeedPost } from "@ajinkyans/core/client";
import { postEdges } from "./post-photos.ts";

const post = { photos: [{ id: "a" }, { id: "b" }, { id: "c" }] } as FeedPost;

describe("postEdges", () => {
  it("has none in the middle of a post", () => {
    assert.deepEqual(postEdges(post, { id: "a" }, { id: "c" }), { previous: false, next: false });
  });

  it("has one on the side where the next photograph is another post's", () => {
    assert.deepEqual(postEdges(post, { id: "z" }, { id: "b" }), { previous: true, next: false });
    assert.deepEqual(postEdges(post, { id: "b" }, { id: "z" }), { previous: false, next: true });
  });

  it("has one on both sides of a photograph posted by itself", () => {
    assert.deepEqual(postEdges({ photos: [{ id: "a" }] } as FeedPost, { id: "y" }, { id: "z" }), { previous: true, next: true });
  });

  it("goes by the post itself and not by how many photographs it should have, so one whose others cannot be read still ends", () => {
    const begun: FeedPost = { ...post, photo_count: 12 };
    assert.deepEqual(postEdges(begun, { id: "b" }, { id: "z" }), { previous: false, next: true });
  });

  it("has none where there is no photograph to go to, or no post is known", () => {
    assert.deepEqual(postEdges(post, null, null), { previous: false, next: false });
    assert.deepEqual(postEdges(undefined, { id: "y" }, { id: "z" }), { previous: false, next: false });
  });
});
