import { isWholePost, keepLinks, photoCardOf, type FeedCard, type FeedPost } from "@ajinkyans/core/client";

// The posts of a list and the photographs in them, for the grid, the cards and the viewer over them.

/** The rest of a post, once it was asked for by itself. `failed` once there is no more to wait for. */
export type RestOfPost = { post: FeedPost | null; failed: boolean };

/** A post that had all its photographs was asked for again for its tags, so nothing else is taken from the answer. */
function withTagsOf(post: FeedPost, read: FeedPost): FeedPost {
  const tagsOf = new Map(read.photos.map((photo) => [photo.id, photo.tagged_usernames]));
  const photos = post.photos.map((photo) => ({ ...photo, tagged_usernames: tagsOf.get(photo.id) ?? photo.tagged_usernames }));
  return { ...post, tagged_usernames: read.tagged_usernames, photos };
}

/** The post with all its photographs, where they have come. The ones it already showed keep the addresses they had. */
export function withTheRest(post: FeedPost, rest: RestOfPost | undefined): FeedPost {
  if (!rest?.post) return post;
  if (isWholePost(post)) return withTagsOf(post, rest.post);
  const [whole] = keepLinks([post], [rest.post]);
  return { ...post, tagged_usernames: whole!.tagged_usernames, photos: whole!.photos, photo_count: whole!.photo_count };
}

/** The posts without what the member has just removed, by a photograph's id or a post's. A post left with nothing goes too. */
export function withoutRemoved(posts: readonly FeedPost[], removed: ReadonlySet<string>): readonly FeedPost[] {
  if (removed.size === 0) return posts;
  return posts.flatMap((post) => {
    const photos = post.photos.filter((photo) => !removed.has(photo.id));
    if (removed.has(post.id) || photos.length === 0) return [];
    const gone = post.photos.length - photos.length;
    return gone === 0 ? post : { ...post, photos, photo_count: post.photo_count - gone };
  });
}

/**
 * Every photograph in hand, one after another, for the viewer. Where a post's others are still on their way there is a gap (null),
 * which the viewer does not step over, so it never passes a photograph by. Once they are known not to come there is none.
 */
export function viewerPhotos(posts: readonly FeedPost[], isComing: (post: FeedPost) => boolean): (FeedCard | null)[] {
  return posts.flatMap((post) => {
    const cards: (FeedCard | null)[] = post.photos.map((photo) => photoCardOf(post, photo));
    return isWholePost(post) || !isComing(post) ? cards : [...cards, null];
  });
}

const postIndexOf = (posts: readonly FeedPost[], photoId: string | null) => (photoId == null ? -1 : posts.findIndex((post) => post.photos.some((photo) => photo.id === photoId)));

/** Which of its post's photographs this is, out of all the post has. Null when it is the only one. */
export function placeInPost(posts: readonly FeedPost[], photoId: string | null): { position: number; count: number } | null {
  const post = posts[postIndexOf(posts, photoId)];
  if (!post || post.photo_count < 2) return null;
  return { position: post.photos.findIndex((photo) => photo.id === photoId) + 1, count: post.photo_count };
}

/** On which sides of the open photograph another post begins. */
export type PostEdges = { previous: boolean; next: boolean };
type Neighbour = { id: string } | null;

/** It goes by the photographs in hand, not by how many the post should have: one whose others cannot be read ends as well. */
export function postEdges(post: Pick<FeedPost, "photos"> | undefined, previous: Neighbour, next: Neighbour): PostEdges {
  const outside = (neighbour: Neighbour) => post != null && neighbour != null && !post.photos.some(({ id }) => id === neighbour.id);
  return { previous: outside(previous), next: outside(next) };
}

/** The posts worth having whole while the viewer is open: the one it is on and its two neighbours, if they are not already. */
export function postsAround(posts: readonly FeedPost[], photoId: string | null): string[] {
  const at = postIndexOf(posts, photoId);
  if (at < 0) return [];
  return posts.slice(Math.max(0, at - 1), at + 2).filter((post) => !isWholePost(post)).map(({ id }) => id);
}
