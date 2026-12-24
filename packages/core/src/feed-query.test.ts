import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE } from "./constants";
import { feedArgs, feedCursorFrom } from "./feed-query";
import { photoRow, postRow } from "./feed-post-fixture";
import { fetchPhoto, fetchPosts, photoFiltersKey, type CoreClient } from "./queries";

const last = {
  id: "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01",
  created_at: "2026-12-18T10:00:00.123456+00:00",
  capture_on: "1998-06-21",
};

// A stand-in for supabase-js that records each function call and answers with what it is given.
function fake(answer: { data?: unknown; error?: unknown }) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
    },
    from: () => {
      throw new Error("no table is read for an empty page");
    },
  } as unknown as CoreClient;
  return { client, calls };
}

describe("feedCursorFrom", () => {
  it("is built from the last row's posted time and id, and nothing else", () => {
    expect(feedCursorFrom(last)).toEqual({ createdAt: last.created_at, id: last.id });
  });
});

describe("feedArgs", () => {
  it("sends every filter, the posted-order cursor and the page size, and no capture-date cursor", () => {
    expect(
      feedArgs({
        batchYear: 1998,
        decade: 1990,
        house: "karve",
        occasion: "sports",
        schoolNumber: "1204",
        cursor: feedCursorFrom(last),
      }),
    ).toEqual({
      p_batch: 1998,
      p_decade: 1990,
      p_house: "karve",
      p_occasion: "sports",
      p_school_number: "1204",
      p_cursor_created_at: last.created_at,
      p_cursor_id: last.id,
      p_limit: PHOTO_PAGE_SIZE,
      p_uploader: null,
      p_post_id: null,
    });
  });

  it("asks for one member's posts, or for one post", () => {
    const member = "11111111-1111-4111-8111-111111111111";
    expect(feedArgs({ uploaderId: member })).toMatchObject({ p_uploader: member, p_post_id: null, p_limit: PHOTO_PAGE_SIZE });
    expect(feedArgs({ postId: last.id })).toMatchObject({ p_post_id: last.id, p_uploader: null });
  });

  it("sends nulls for the first page with no filters", () => {
    expect(feedArgs({})).toEqual({
      p_batch: null,
      p_decade: null,
      p_house: null,
      p_occasion: null,
      p_school_number: null,
      p_cursor_created_at: null,
      p_cursor_id: null,
      p_limit: PHOTO_PAGE_SIZE,
      p_uploader: null,
      p_post_id: null,
    });
  });
});

describe("fetchPosts", () => {
  it("reads the Feed through feed_posts with exactly those arguments, and in that one call only", async () => {
    const { client, calls } = fake({ data: [] });
    const filters = { batchYear: 2004, cursor: feedCursorFrom(last) };
    expect(await fetchPosts(client, filters)).toEqual([]);
    expect(calls).toEqual([{ fn: "feed_posts", args: feedArgs(filters) }]);
  });

  it("turns each row into a post whose photographs carry their files' time, size, held flag and likes, without asking again", async () => {
    const { client, calls } = fake({ data: [postRow([photoRow(last.id, { width: 10, height: 20, moderation_status: "pending", like_count: 2 })])] });
    const [post] = await fetchPosts(client, {});
    expect(post!.photos).toEqual([expect.objectContaining({ id: last.id, updated_at: "2026-12-18T10:05:00+00:00", width: 10, height: 20, held: true, like_count: 2 })]);
    expect(calls).toHaveLength(1);
  });

  it("throws the database's error", async () => {
    const { client } = fake({ error: new Error("denied") });
    await expect(fetchPosts(client, {})).rejects.toThrow("denied");
  });
});

describe("fetchPhoto", () => {
  const row = { id: last.id, uploader_username: "Ravi", uploader_school_number: "1204", decade: 1990, moderation_status: "clear", updated_at: "t" };

  it("asks for that one photograph, for its own page", async () => {
    const { client, calls } = fake({ data: [row] });
    expect(await fetchPhoto(client, last.id)).toMatchObject({ id: last.id, uploader_username: "Ravi", held: false });
    expect(calls).toEqual([{ fn: "feed_photos", args: { p_photo_id: last.id, p_limit: 1 } }]);
  });

  it("is nothing when the member may not see it, or another came back, and throws the database's error", async () => {
    for (const data of [[], null, [{ ...row, id: "other" }]]) expect(await fetchPhoto(fake({ data }).client, last.id)).toBeNull();
    await expect(fetchPhoto(fake({ error: new Error("denied") }).client, last.id)).rejects.toThrow("denied");
  });
});

describe("photoFiltersKey", () => {
  it("names each page by its filters and its posted-order cursor only", () => {
    expect(photoFiltersKey({ batchYear: 1998, cursor: feedCursorFrom(last) })).toEqual([
      "photos", 1998, null, null, null, null, last.created_at, last.id, null, null,
    ]);
    expect(photoFiltersKey({ uploaderId: "11111111-1111-4111-8111-111111111111" }).at(-2)).toBe("11111111-1111-4111-8111-111111111111");
  });
});
