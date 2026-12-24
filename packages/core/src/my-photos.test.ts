import { describe, expect, it } from "vitest";
import { feedPagePath } from "./feed-page";
import { feedCursorFrom } from "./feed-query";
import { fetchMyPhotos, myPhotosKey, myPhotosOwnerKey, myPhotosQueryOptions } from "./my-photos";

const ownerId = "11111111-1111-4111-8111-111111111111";
const photoId = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const row = { id: photoId, uploader_id: ownerId, created_at: "2026-12-18T10:00:00.123456+00:00" };

function fake(photos: unknown[], status = 200) {
  const asked: string[] = [];
  const ask = async (path: string) => {
    asked.push(path);
    return Response.json({ photos }, { status });
  };
  return { ask, asked };
}

describe("fetchMyPhotos", () => {
  it("asks the server for the signed-in member's own photographs, and never says whose, so nobody can ask for another's", async () => {
    const { ask, asked } = fake([row]);
    expect(await fetchMyPhotos(ask, ownerId, null)).toEqual([row]);
    expect(asked).toEqual([feedPagePath({ mine: true })]);
    expect(asked[0]).not.toContain(ownerId);
  });

  it("pages after the last card with the same cursor the Feed uses", async () => {
    const { ask, asked } = fake([]);
    await fetchMyPhotos(ask, ownerId, feedCursorFrom(row));
    expect(asked).toEqual([feedPagePath({ mine: true, cursor: { createdAt: row.created_at, id: photoId } })]);
  });

  it("drops any row that is not the member's own, even if one were ever sent", async () => {
    const other = { ...row, id: "9d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e03", uploader_id: "22222222-2222-4222-8222-222222222222" };
    expect((await fetchMyPhotos(fake([row, other]).ask, ownerId, null)).map((card) => card.id)).toEqual([photoId]);
  });

  it("throws when the server refuses", async () => {
    await expect(fetchMyPhotos(fake([], 503).ask, ownerId, null)).rejects.toBeTruthy();
  });
});

describe("the keys", () => {
  it("name each page by its owner and cursor, and every page starts with the owner's key", () => {
    expect(myPhotosOwnerKey(ownerId)).toEqual(["my-photos", ownerId]);
    expect(myPhotosKey(ownerId, null)).toEqual(["my-photos", ownerId, null, null]);
    expect(myPhotosKey(ownerId, feedCursorFrom(row))).toEqual(["my-photos", ownerId, row.created_at, photoId]);
  });

  it("are the ones the page is read and fetched ahead under", () => {
    expect(myPhotosQueryOptions(fake([]).ask, ownerId, null).queryKey).toEqual(myPhotosKey(ownerId, null));
  });
});
