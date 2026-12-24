import { labelFor, OCCASIONS, photoCardOf, variantSize, type FeedPost, type PhotoCard, type Size } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { avatar, type Avatar } from "@/lib/avatar";
import { placeholderTone, type PlaceholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "./photo-images";

/** One photograph of a post, shown whole, worked out before it is drawn. */
export type PostSlide = {
  id: string;
  photo: PhotoCard;
  // The screen-size copy's address. Never the original's.
  url: string | null;
  size: Size;
  placeholder: PlaceholderTone;
  held: boolean;
};
export type PostCardModel = {
  // The first photograph's shape, so the post's room is kept before any picture has come and stays as the member swipes.
  size: Size;
  // A place for every photograph of the post. One that is not in hand yet is null until it comes.
  slides: readonly (PostSlide | null)[];
};

export function postCardModel(post: FeedPost, imagesFor: (photo: ImagePhoto) => PhotoImageUrls): PostCardModel {
  const slides = post.photos.map((photo) => ({
    id: photo.id,
    photo: photoCardOf(post, photo),
    url: imagesFor(photo).display,
    size: variantSize(photo, "display") ?? TILE_SIZE,
    placeholder: placeholderTone(photo.id),
    held: photo.held === true,
  }));
  const toCome = Array.from({ length: Math.max(0, post.photo_count - slides.length) }, () => null);
  return { size: slides[0]?.size ?? TILE_SIZE, slides: [...slides, ...toCome] };
}

/** The words around a post, each said once. Any of them can be missing, and then its line is not drawn. */
export type PostWords = {
  // The uploader's initials. None on a family link.
  avatar: Avatar | null;
  // Who and which batch, then what and when. The year is the one photograph's on the screen, since a post can span several.
  header: string;
  detail: string;
  caption: string | null;
  tagged: string | null;
  // Who and which batch, as short as the viewer needs it. On a family link only the batch.
  byline: string;
};

const NAMED_AT_MOST = 2;

/** "With Anil", "With Anil and Suresh", "With Anil and 2 others", "With Anil, Suresh and 2 others". Never "and 1 others". */
export function taggedLine(names: readonly string[]): string | null {
  const known = names.map((name) => name.trim()).filter((name) => name.length > 0);
  if (known.length === 0) return null;
  if (known.length <= NAMED_AT_MOST) return copy.post.with(known, 0);
  const named = known.length === NAMED_AT_MOST + 1 ? NAMED_AT_MOST - 1 : NAMED_AT_MOST;
  return copy.post.with(known.slice(0, named), known.length - named);
}

const line = (parts: readonly string[]) => copy.photo.byline(parts.filter((part) => part.length > 0));
const batchOf = (post: FeedPost) => (post.batch_year == null ? "" : copy.batch.title(post.batch_year));

function ownWords(post: FeedPost, photo: Pick<PhotoCard, "capture_year"> | null) {
  const year = photo?.capture_year;
  return { detail: line([labelFor(OCCASIONS, post.occasion), year == null ? "" : String(year)]), caption: post.caption?.trim() || null };
}

export type WordsFor = (post: FeedPost, photo: Pick<PhotoCard, "capture_year"> | null) => PostWords;

export const memberPostWords: WordsFor = (post, photo) => {
  const name = post.uploader_username.trim() || copy.photo.anonymous;
  return {
    avatar: avatar({ id: post.uploader_id, username: name }),
    header: line([name, batchOf(post)]),
    byline: line([name, post.batch_year == null ? "" : String(post.batch_year)]),
    tagged: taggedLine(post.tagged_usernames),
    ...ownWords(post, photo),
  };
};

/** A family visitor's: the post's own facts only, and never a member's name, whatever the post might carry. */
export const familyPostWords: WordsFor = (post, photo) => ({
  avatar: null,
  header: batchOf(post),
  byline: batchOf(post),
  tagged: null,
  ...ownWords(post, photo),
});
