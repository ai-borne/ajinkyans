import { POST_FIRST_PHOTOS, type Database } from "@ajinkyans/core";
import { FEED_PHOTOS, uuid, type FeedRow } from "./fake-data.ts";

// The made-up photographs as posts. Each photograph of FEED_PHOTOS is a post by itself but one, which was added together with
// others: they are in ALL_PHOTOS only, so FEED_PHOTOS is what a grid shows, one photograph for each post.

type Functions = Database["public"]["Functions"];
type PostRow = Functions["feed_posts"]["Returns"][number];
type SharedPostRow = Functions["shared_posts"]["Returns"][number];

const TOGETHER_AT = 6;
const OTHERS = 4;
export const TOGETHER_COVER = FEED_PHOTOS[TOGETHER_AT]!;
export const TOGETHER_COUNT = OTHERS + 1;
export const TOGETHER_CAPTION = "The whole team, after the final";

const others: readonly FeedRow[] = Array.from({ length: OTHERS }, (_, index) => ({
  ...TOGETHER_COVER,
  id: uuid(5, index + 1),
  // Each with its own likes and one with another shape, so a test can tell which is on the screen.
  like_count: 50 + index,
  liked_by_me: false,
  ...(index === 0 ? { width: 1800, height: 2400 } : {}),
}));
export const TOGETHER_IDS: readonly string[] = [TOGETHER_COVER, ...others].map(({ id }) => id);

/** Every photograph there is a file for. */
export const ALL_PHOTOS: readonly FeedRow[] = [...FEED_PHOTOS, ...others];

const STILL_THERE = 9;
/** Photographs that a phone may keep though no list here shows them: the server still has them. */
export const stillThere = (index: number) => uuid(STILL_THERE, index);
/** Whether the member may see it, as public.photos_not_shown looks at it. */
export const isShown = (id: string) => ALL_PHOTOS.some((photo) => photo.id === id) || id.startsWith(stillThere(0).slice(0, 8));

const photoOf = ({ id, capture_year, capture_on, updated_at, width, height, moderation_status, tagged_usernames, like_count, liked_by_me }: FeedRow) => ({
  id, capture_year, capture_on, updated_at, width, height, moderation_status, tagged_usernames, like_count, liked_by_me,
});

/** Every post with all its photographs, newest first. A list shows only the first of them. */
export const FEED_POSTS: readonly PostRow[] = FEED_PHOTOS.map((cover, index) => {
  const photos = [cover, ...(index === TOGETHER_AT ? others : [])].map(photoOf);
  const { uploader_id, uploader_username, batch_year, house, occasion, occasion_note, created_at, tagged_usernames, moderation_status } = cover;
  return {
    id: uuid(4, index + 1),
    uploader_id, uploader_username, batch_year, house, occasion, created_at, tagged_usernames,
    caption: index === TOGETHER_AT ? TOGETHER_CAPTION : occasion_note,
    photo_count: photos.length,
    held: moderation_status !== "clear",
    photos,
  };
});

/** As a list brings a post: its first photographs, and how many there are. */
export const inAList = <Post extends { photos: unknown[] }>(post: Post): Post => ({ ...post, photos: post.photos.slice(0, POST_FIRST_PHOTOS) });

/** What a batch family link shows, with nothing in it that names a member. */
export const FAMILY_POSTS: readonly SharedPostRow[] = FEED_POSTS.filter((post) => !post.held)
  .slice(0, 6)
  .map(({ id, caption, batch_year, house, occasion, created_at, photo_count, photos }) => ({
    id, caption, batch_year, house, occasion, created_at, photo_count,
    photos: photos.map((photo) => ({ id: photo.id, capture_year: photo.capture_year, capture_on: photo.capture_on, updated_at: photo.updated_at, width: photo.width, height: photo.height })),
  }));
export const FAMILY_PHOTO_IDS: readonly string[] = FAMILY_POSTS.flatMap(({ photos }) => photos.map(({ id }) => id));
