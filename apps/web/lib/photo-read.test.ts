import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CoreClient } from "@ajinkyans/core/client";
import { readFirstPhotos, readPhotoPage } from "./photo-read.ts";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const memberId = "11111111-1111-4111-8111-111111111111";

const row = {
  id: photoId,
  uploader_id: memberId,
  uploader_username: "Meera",
  uploader_school_number: "4321",
  capture_year: 1998,
  capture_on: "1998-06-21",
  decade: 1990,
  batch_year: 2001,
  house: "karve",
  occasion: "sports",
  occasion_note: null,
  created_at: "2026-12-18T10:00:00+00:00",
  tagged_usernames: ["Asha", "Vikram"],
  updated_at: "2026-12-18T10:05:00+00:00",
  width: 4000,
  height: 3000,
  moderation_status: "clear",
  like_count: 2,
  liked_by_me: true,
};

// Records every call. Only the one function may be called: a table read, or a second function, fails the test.
function fake(answer: { data?: unknown; error?: unknown } | "throws") {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      if (answer === "throws") return Promise.reject(new Error("network"));
      return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
    },
    from: () => {
      throw new Error("the photograph's page reads no table: the uploader's name and the tags come in the one call");
    },
  } as unknown as CoreClient;
  return { client, calls };
}

describe("readPhotoPage", () => {
  it("reads the photograph, its uploader's name, its tagged names and its likes in one call", async () => {
    const { client, calls } = fake({ data: [row] });
    const page = await readPhotoPage(client, photoId, "alumnus");
    assert.deepEqual(calls, [
      {
        fn: "feed_photos",
        args: {
          p_batch: null,
          p_decade: null,
          p_house: null,
          p_occasion: null,
          p_school_number: null,
          p_cursor_created_at: null,
          p_cursor_id: null,
          p_limit: 1,
          p_uploader: null,
          p_photo_id: photoId,
        },
      },
    ]);
    assert.equal(page?.photo.uploader_username, "Meera");
    assert.deepEqual(page?.photo.tagged_usernames, ["Asha", "Vikram"]);
    assert.equal(page?.photo.like_count, 2);
    assert.equal(page?.photo.liked_by_me, true);
    assert.equal(page?.photo.held, false);
  });

  it("makes the same one call for the member's own photograph, so there is no separate lookup of their name", async () => {
    const { client, calls } = fake({ data: [row] });
    await readPhotoPage(client, photoId, "admin");
    assert.equal(calls.length, 1);
  });

  it("says only an admin may remove it", async () => {
    assert.equal((await readPhotoPage(fake({ data: [row] }).client, photoId, "admin"))?.canDelete, true);
    assert.equal((await readPhotoPage(fake({ data: [row] }).client, photoId, "alumnus"))?.canDelete, false);
  });

  it("marks a photograph that is still held", async () => {
    const page = await readPhotoPage(fake({ data: [{ ...row, moderation_status: "pending" }] }).client, photoId, "alumnus");
    assert.equal(page?.photo.held, true);
  });

  it("gives nothing for a photograph the member may not see or that does not exist, and when the call fails", async () => {
    for (const answer of [{ data: [] }, { data: null }, { error: { message: "denied" } }, "throws"] as const) {
      assert.equal(await readPhotoPage(fake(answer).client, photoId, "alumnus"), null);
    }
  });

  it("gives nothing if the database were to send a different photograph than the one asked for", async () => {
    const other = { ...row, id: "7d3f5a52-0c2e-4f6e-9a55-000000000099" };
    assert.equal(await readPhotoPage(fake({ data: [other] }).client, photoId, "alumnus"), null);
  });
});

describe("readFirstPhotos", () => {
  it("reads one page of the Feed, or of one batch, in the one call the browser would make", async () => {
    for (const batchYear of [null, 2001]) {
      const { client, calls } = fake({ data: [row] });
      const photos = await readFirstPhotos(client, batchYear);
      assert.deepEqual(photos?.map((photo) => photo.id), [photoId]);
      assert.equal(calls.length, 1);
      const args = calls[0]?.args as Record<string, unknown>;
      assert.deepEqual([args.p_batch, args.p_cursor_id, args.p_limit], [batchYear, null, 24]);
    }
  });

  it("tells an archive with nothing in it from a read that failed, so only the second is read again", async () => {
    assert.deepEqual(await readFirstPhotos(fake({ data: [] }).client, null), []);
    for (const answer of [{ error: { message: "denied" } }, "throws"] as const) {
      assert.equal(await readFirstPhotos(fake(answer).client, null), null);
    }
  });

  it("gives up on a read that takes too long, so a slow database never holds the page back", async () => {
    const never = { rpc: () => new Promise(() => undefined) } as unknown as CoreClient;
    assert.equal(await readFirstPhotos(never, null, 5), null);
  });
});
