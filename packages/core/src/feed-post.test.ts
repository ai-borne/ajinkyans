import { describe, expect, it } from "vitest";
import { feedPost, photoRow, postRow, sharedRow } from "./feed-post-rows";
import { isWholePost, mapPostPhotos, photoCardOf, postFromRow, postFromSharedRow } from "./feed-post";

const a = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const b = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const row = postRow([photoRow(a, { like_count: 3, liked_by_me: true, tagged_usernames: ["Mira"] }), photoRow(b, { moderation_status: "quarantined" })], {
  photo_count: 5,
  held: true,
  tagged_usernames: ["Lata", "Mira"],
});

describe("a post from the database's row", () => {
  it("says who, the words, the batch and the tagged names once, and holds only each photograph's own facts", () => {
    const post = postFromRow(row);
    expect(post).toMatchObject({ uploader_username: "Ravi", caption: "Sports day", batch_year: 2001, photo_count: 5, held: true, tagged_usernames: ["Lata", "Mira"] });
    expect(post.photos[0]).toEqual({
      id: a, capture_year: 1998, capture_on: "1998-06-21", tagged_usernames: ["Mira"], updated_at: "2026-12-18T10:05:00+00:00",
      width: 4000, height: 3000, held: false, like_count: 3, liked_by_me: true,
    });
    expect(post.photos[1]).toMatchObject({ held: true, like_count: 0 });
    expect(post.photos[1]).not.toHaveProperty("moderation_status");
  });

  it("passes on nothing it does not know, such as a school number a later row might carry", () => {
    const odd = { ...row, uploader_school_number: "1204", photos: [{ ...photoRow(a), school_number: "1204" }] };
    expect(JSON.stringify(postFromRow(odd))).not.toContain("1204");
  });

  it("gives no like facts that are not a whole count and a yes or no", () => {
    const post = postFromRow(postRow([photoRow(a, { like_count: 1.5, liked_by_me: "yes" as never })]));
    expect(post.photos[0]).toMatchObject({ like_count: null, liked_by_me: null });
  });
});

describe("a post on a family link", () => {
  const post = postFromSharedRow(sharedRow([photoRow(a)]));

  it("has the same shape, with every place for a member's name empty and nothing said about likes", () => {
    expect(Object.keys(post).sort()).toEqual(Object.keys(postFromRow(row)).sort());
    expect(post).toMatchObject({ caption: "Sports day", uploader_id: "", uploader_username: "", tagged_usernames: [], held: false });
    expect(post.photos[0]).toMatchObject({ id: a, tagged_usernames: [] });
    expect(post.photos[0]).not.toHaveProperty("like_count");
    expect(post.photos[0]).not.toHaveProperty("liked_by_me");
  });
});

describe("a post on a family link whose row carries more than it should", () => {
  it("still names nobody and says nothing about likes", () => {
    const [post] = [postFromSharedRow({ ...row, photos: row.photos } as never)];
    expect(JSON.stringify(post)).not.toMatch(/Ravi|Mira|Lata|like/);
  });
});

describe("one photograph of a post, for the viewer", () => {
  it("is its own facts with its post's words and uploader", () => {
    const post = postFromRow(row);
    expect(photoCardOf(post, post.photos[0]!)).toMatchObject({
      id: a, uploader_username: "Ravi", occasion_note: "Sports day", batch_year: 2001, created_at: row.created_at, like_count: 3, tagged_usernames: ["Mira"],
    });
  });
});

describe("a post in a list", () => {
  it("is whole only once every one of its photographs is in hand", () => {
    expect(isWholePost(feedPost([photoRow(a), photoRow(b)]))).toBe(true);
    expect(isWholePost(postFromRow(row))).toBe(false);
  });

  it("stays the very same object when none of its photographs changed", () => {
    const posts = [feedPost([photoRow(a)]), feedPost([photoRow(b)], { id: "other" })];
    const after = mapPostPhotos(posts, (photo) => (photo.id === b ? { ...photo, like_count: 9 } : photo));
    expect(after[0]).toBe(posts[0]);
    expect(after[1]!.photos[0]!.like_count).toBe(9);
    expect(posts[1]!.photos[0]!.like_count).toBe(0);
  });
});
