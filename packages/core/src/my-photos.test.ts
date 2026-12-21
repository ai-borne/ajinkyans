import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE } from "./constants";
import { feedCursorFrom } from "./feed-query";
import { fetchMyPhotos, myPhotosKey, myPhotosOwnerKey } from "./my-photos";
import type { CoreClient } from "./queries";

const ownerId = "11111111-1111-4111-8111-111111111111";
const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

const row = {
  id: photoId,
  uploader_id: ownerId,
  uploader_username: "Ravi Patil",
  uploader_school_number: "1204",
  capture_year: 1998,
  capture_on: "1998-06-21",
  decade: 1990,
  batch_year: 2001,
  house: "nehru",
  occasion: "sports",
  occasion_note: null,
  created_at: "2026-12-18T10:00:00.123456+00:00",
  tagged_usernames: ["Asha", "Vikram"],
  updated_at: "2026-12-18T10:05:00+00:00",
  width: 4000,
  height: 3000,
  moderation_status: "clear",
  like_count: 2,
  liked_by_me: false,
};

// A stand-in for supabase-js that records every function call. Nothing else may be called: Me is one call.
function fake(answer: { data?: unknown; error?: unknown }) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
    },
    from: () => {
      throw new Error("Me reads no table: its page, tags and likes come from one call");
    },
  } as unknown as CoreClient;
  return { client, calls };
}

describe("fetchMyPhotos", () => {
  it("asks feed_photos for the member's own photographs, one page, newest first, and makes no other call", async () => {
    const { client, calls } = fake({ data: [row] });
    await fetchMyPhotos(client, ownerId, null);
    expect(calls).toEqual([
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
          p_limit: PHOTO_PAGE_SIZE,
          p_uploader: ownerId,
          p_photo_id: null,
        },
      },
    ]);
  });

  it("pages after the last card with the same cursor the Feed uses", async () => {
    const { client, calls } = fake({ data: [] });
    await fetchMyPhotos(client, ownerId, feedCursorFrom(row));
    expect(calls[0]?.args).toMatchObject({ p_uploader: ownerId, p_cursor_created_at: row.created_at, p_cursor_id: photoId });
  });

  it("gives each card its tags, size, held flag and likes from that one answer", async () => {
    const held = { ...row, id: "8d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02", moderation_status: "pending", width: null, height: null, tagged_usernames: [] };
    const cards = await fetchMyPhotos(fake({ data: [row, held] }).client, ownerId, null);
    expect(cards[0]).toMatchObject({
      id: photoId,
      uploader_username: "Ravi Patil",
      tagged_usernames: ["Asha", "Vikram"],
      width: 4000,
      height: 3000,
      held: false,
      like_count: 2,
      liked_by_me: false,
    });
    expect(cards[1]).toMatchObject({ id: held.id, held: true, width: null, height: null, tagged_usernames: [] });
  });

  it("drops any row that is not the member's own, even if the database were ever to send one", async () => {
    const other = { ...row, id: "9d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e03", uploader_id: "22222222-2222-4222-8222-222222222222" };
    const cards = await fetchMyPhotos(fake({ data: [row, other] }).client, ownerId, null);
    expect(cards.map((card) => card.id)).toEqual([photoId]);
  });

  it("throws when the database reports an error, and gives nothing for no rows", async () => {
    await expect(fetchMyPhotos(fake({ error: { message: "denied" } }).client, ownerId, null)).rejects.toBeTruthy();
    expect(await fetchMyPhotos(fake({ data: null }).client, ownerId, null)).toEqual([]);
  });
});

describe("the keys", () => {
  it("name each page by its owner and cursor, and every page starts with the owner's key", () => {
    expect(myPhotosOwnerKey(ownerId)).toEqual(["my-photos", ownerId]);
    expect(myPhotosKey(ownerId, null)).toEqual(["my-photos", ownerId, null, null]);
    expect(myPhotosKey(ownerId, feedCursorFrom(row))).toEqual(["my-photos", ownerId, row.created_at, photoId]);
  });
});
