import type { PostPhotoRow, PostRow, SharedPostRow } from "./database-screens";
import { postFromRow, type FeedPost } from "./feed-post";

// Rows as feed_posts and shared_posts answer them, for tests that need a post and not a database.
export const photoRow = (id: string, over: Partial<PostPhotoRow> = {}): PostPhotoRow => ({
  id,
  capture_year: 1998,
  capture_on: "1998-06-21",
  updated_at: "2026-12-18T10:05:00+00:00",
  width: 4000,
  height: 3000,
  moderation_status: "clear",
  tagged_usernames: [],
  like_count: 0,
  liked_by_me: false,
  ...over,
});

export const postRow = (photos: PostPhotoRow[], over: Partial<PostRow> = {}): PostRow => ({
  id: "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9d01",
  uploader_id: "11111111-1111-4111-8111-111111111111",
  uploader_username: "Ravi",
  caption: "Sports day",
  batch_year: 2001,
  house: "karve",
  occasion: "sports",
  created_at: "2026-12-18T10:00:00.123456+00:00",
  photo_count: photos.length,
  held: false,
  tagged_usernames: [],
  photos,
  ...over,
});

export const sharedRow = (photos: PostPhotoRow[]): SharedPostRow => {
  const { id, caption, batch_year, house, occasion, created_at, photo_count } = postRow(photos);
  const own = photos.map(({ id: photo, capture_year, capture_on, updated_at, width, height }) => ({ id: photo, capture_year, capture_on, updated_at, width, height }));
  return { id, caption, batch_year, house, occasion, created_at, photo_count, photos: own };
};

export const feedPost = (photos: PostPhotoRow[], over: Partial<PostRow> = {}): FeedPost => postFromRow(postRow(photos, over));
