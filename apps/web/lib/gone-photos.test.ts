import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { myPhotosKey, photoFiltersKey, type FeedPost } from "@ajinkyans/core/client";
import { forgetPhotoAt, noteGonePhoto, watchForGonePhotos } from "./gone-photos.ts";

const id = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const post = (...photos: number[]) => ({ id: `post-${photos[0]}`, created_at: "2026-12-01T00:00:00+00:00", photo_count: photos.length, photos: photos.map((n) => ({ id: id(n) })) }) as unknown as FeedPost;

function phone() {
  const forgotten: string[] = [];
  return { forgotten, forget: async (photoId: string) => void forgotten.push(photoId) };
}

describe("a list that is read again without a photograph", () => {
  function watched() {
    const { forgotten, forget } = phone();
    const queries = new QueryClient();
    watchForGonePhotos(queries, forget);
    return { forgotten, queries };
  }

  it("wipes the phone's copy of it, from the Feed, a Batch page, Me or one post", () => {
    const { forgotten, queries } = watched();
    const keys = [photoFiltersKey({}), photoFiltersKey({ batchYear: 2004 }), myPhotosKey("m1", null), photoFiltersKey({ postId: "post-1" })];
    for (const key of keys) queries.setQueryData(key, [post(1, 2)]);
    assert.deepEqual(forgotten, []);
    for (const key of keys) queries.setQueryData(key, [{ ...post(2), id: "post-1" }]);
    assert.deepEqual(forgotten, keys.map(() => id(1)));
    queries.setQueryData(keys[3]!, []);
    assert.deepEqual(forgotten.slice(keys.length), [id(2)]);
  });

  it("wipes nothing for a change of likes, a list that failed, or a list of something else", async () => {
    const { forgotten, queries } = watched();
    const key = photoFiltersKey({});
    queries.setQueryData(key, [post(1)]);
    queries.setQueryData(key, (before: unknown) => [{ ...(before as FeedPost[])[0]! }]);
    await queries.fetchQuery({ queryKey: key, queryFn: () => Promise.reject(new Error("down")), retry: false }).catch(() => undefined);
    for (const data of [[post(1)], []]) queries.setQueryData(["shared", null, null, null], data);
    queries.setQueryData(["profile", "m1"], { id: "m1" });
    assert.deepEqual(forgotten, []);
  });

  it("knows a list that was handed over with the page, before the browser asked for any", () => {
    const { forgotten, queries } = watched();
    const queryKey = photoFiltersKey({});
    queries.getQueryCache().build(queries, { queryKey, initialData: [post(1)] });
    queries.setQueryData(queryKey, []);
    assert.deepEqual(forgotten, [id(1)]);
  });
});

describe("an answer that a photograph is not there", () => {
  it("wipes the phone's copy of the one it was about, and only a 404 says so", async () => {
    const { forgotten, forget } = phone();
    noteGonePhoto(404, `/api/v1/photos/${id(1)}/tags`, forget);
    noteGonePhoto(404, `/api/v1/photos/${id(2)}`, forget);
    for (const status of [200, 400, 401, 403, 409, 429, 500, 503]) noteGonePhoto(status, `/api/v1/photos/${id(3)}/tags`, forget);
    for (const path of ["/api/v1/feed", "/api/v1/photos/latest", `/api/v1/shares/${id(4)}`]) noteGonePhoto(404, path, forget);
    assert.deepEqual(forgotten, [id(1), id(2)]);
  });

  it("does the same for a photograph's own page, by its address", () => {
    const { forgotten, forget } = phone();
    for (const path of [`/photo/${id(1)}`, "/photo/none", "/batch/2004", "/"]) forgetPhotoAt(path, forget);
    assert.deepEqual(forgotten, [id(1)]);
  });
});
