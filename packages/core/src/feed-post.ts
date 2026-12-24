import type { PhotoCard } from "./database";
import type { PostPhotoRow, PostRow, SharedPostRow } from "./database-screens";
import { wholeCount, yesOrNo, type FeedCard } from "./feed-card";
import { factsFromRow, type PhotoFileFacts } from "./photo-versions";

// A post (Phase 8b): one upload, however many photographs it holds. Every list is a list of these, for the website and a later
// app alike. What is the same for every photograph in it (who, the words, the batch) is said once, on the post.

/** One photograph in a post, with only what is its own. */
export type PostPhoto = Pick<PhotoCard, "id" | "capture_year" | "capture_on" | "tagged_usernames" | "like_count" | "liked_by_me" | "link"> & PhotoFileFacts;

export type FeedPost = Pick<PostRow, "id" | "uploader_id" | "uploader_username" | "caption" | "batch_year" | "house" | "occasion" | "created_at" | "tagged_usernames"> & {
  // How many photographs it has for whoever is looking. `photos` holds the first of them, or all once it was asked for by itself.
  photo_count: number;
  // Whether any of them is waiting for review. Only its uploader and the admins are ever told so.
  held: boolean;
  photos: PostPhoto[];
};

function photoFromRow(row: PostPhotoRow): PostPhoto {
  const { id, capture_year, capture_on, tagged_usernames } = row;
  return { id, capture_year, capture_on, tagged_usernames, ...factsFromRow(row), like_count: wholeCount(row.like_count), liked_by_me: yesOrNo(row.liked_by_me) };
}

/** A family visitor's photograph: nothing about likes, and nobody named, whatever a row might one day carry. */
function photoFromSharedRow({ id, capture_year, capture_on, updated_at, width, height }: SharedPostRow["photos"][number]): PostPhoto {
  return { id, capture_year, capture_on, tagged_usernames: [], ...factsFromRow({ updated_at, width, height }) };
}

/** Named one by one, so nothing the database might one day add to a row reaches a phone by accident. */
function postFacts(row: Omit<SharedPostRow, "photos">) {
  const { id, caption, batch_year, house, occasion, created_at, photo_count } = row;
  return { id, caption, batch_year, house, occasion, created_at, photo_count };
}

export function postFromRow(row: PostRow): FeedPost {
  const { uploader_id, uploader_username, tagged_usernames } = row;
  return { ...postFacts(row), uploader_id, uploader_username, tagged_usernames, held: row.held === true, photos: row.photos.map(photoFromRow) };
}

/** A family visitor's post: the same shape, with every place for a member's name left empty. */
export function postFromSharedRow(row: SharedPostRow): FeedPost {
  return { ...postFacts(row), uploader_id: "", uploader_username: "", tagged_usernames: [], held: false, photos: row.photos.map(photoFromSharedRow) };
}

/** The photograph as the viewer draws it: its own facts, and its post's. */
export function photoCardOf(post: FeedPost, photo: PostPhoto): FeedCard {
  const { uploader_id, uploader_username, batch_year, house, occasion, created_at, caption } = post;
  return { uploader_id, uploader_username, batch_year, house, occasion, created_at, occasion_note: caption, ...photo };
}

/** Whether every photograph of the post is in hand, and not only its first ones. */
export function isWholePost(post: Pick<FeedPost, "photo_count" | "photos">): boolean {
  return post.photos.length >= post.photo_count;
}

/** The posts with each photograph changed one way. A post none of whose photographs changed stays the very same object. */
export function mapPostPhotos(posts: readonly FeedPost[], change: (photo: PostPhoto, post: FeedPost) => PostPhoto): FeedPost[] {
  return posts.map((post) => {
    const photos = post.photos.map((photo) => change(photo, post));
    return photos.some((photo, at) => photo !== post.photos[at]) ? { ...post, photos } : post;
  });
}
