import { photoCardOf, variantSize, type FeedPost, type PhotoCard, type Size } from "@ajinkyans/core";
import { placeholderTone, type PlaceholderTone } from "@/lib/photo-placeholder";
import { TILE_SIZE, type ImagePhoto, type PhotoImageUrls } from "./photo-images";

// Everything a gallery tile needs, worked out before it is drawn, so the screen only has to draw it. One tile is one post.
export type TileModel = {
  id: string;
  post: FeedPost;
  // The post's first photograph, which the tile shows and opens.
  photo: PhotoCard;
  // How many photographs the post has. The tile says so when there is more than one.
  count: number;
  // The thumbnail's address. Never a larger copy.
  url: string | null;
  // The thumbnail's size in pixels, or null while the photograph's size is not known. The tile states it on its picture,
  // and states the four to three box when it is null. The tile's own square does not depend on it.
  width: number | null;
  height: number | null;
  // The soft colour the tile shows while its picture loads.
  placeholder: PlaceholderTone;
  // True only when a photograph of the post is known to be held for review. An unknown status is never shown as held.
  held: boolean;
};

// A tile for each post, in exactly the order the list came in. A post with no photograph in hand has nothing to show.
export function archiveTiles(posts: readonly FeedPost[], imagesFor: (photo: ImagePhoto) => PhotoImageUrls): TileModel[] {
  return posts.flatMap((post) => {
    const first = post.photos[0];
    if (!first) return [];
    const size = variantSize(first, "thumb");
    return {
      id: post.id,
      post,
      photo: photoCardOf(post, first),
      count: post.photo_count,
      url: imagesFor(first).thumb,
      width: size?.width ?? null,
      height: size?.height ?? null,
      placeholder: placeholderTone(first.id),
      held: post.held === true,
    };
  });
}

// The width and height a tile states for its picture: the thumbnail's own, or the four to three box when not known.
export function tileImageSize(tile: TileModel): Size {
  return tile.width != null && tile.height != null ? { width: tile.width, height: tile.height } : TILE_SIZE;
}
