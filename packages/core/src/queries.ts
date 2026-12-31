import { queryOptions, replaceEqualDeep, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Occasion, PhotoHouse } from "./database";
import { cardFromFeedRow, cardsFromHeldRows, type FeedCard } from "./feed-card";
import { postFromRow, type FeedPost } from "./feed-post";
import { fetchFeedPage, keepLinks, type AskServer } from "./feed-page";
import { feedArgs, type FeedCursor } from "./feed-query";
import { fetchNotices } from "./notices";

export type { FeedCard } from "./feed-card";

export type CoreClient = SupabaseClient<Database>;

export type PhotoFilters = {
  batchYear?: number | null;
  decade?: number | null;
  house?: PhotoHouse | null;
  occasion?: Occasion | null;
  schoolNumber?: string | null;
  cursor?: FeedCursor | null;
  // Only that member's posts (Me), or only that post, with all its photographs. The database still decides who may see it.
  uploaderId?: string | null;
  postId?: string | null;
};

/** The filters a screen may ask the server for. */
export type FeedFilters = Omit<PhotoFilters, "uploaderId">;

export function photoFiltersKey(filters: PhotoFilters) {
  return [
    "photos",
    filters.batchYear ?? null,
    filters.decade ?? null,
    filters.house ?? null,
    filters.occasion ?? null,
    filters.schoolNumber ?? null,
    filters.cursor?.createdAt ?? null,
    filters.cursor?.id ?? null,
    filters.uploaderId ?? null,
    filters.postId ?? null,
  ] as const;
}

const CURSOR_AT = [6, 7];
/** Names the list that a page belongs to: the same for all its pages, and for no other list's. */
export const listOf = (key: readonly unknown[]): string => JSON.stringify(key.filter((_, at) => !CURSOR_AT.includes(at)));

// One page of the Feed (or of a Batch page, which is the Feed filtered to one year, or Me, which is it filtered to one
// member), newest posted first. One call: each photograph already carries its files' time, its size and its likes. The server
// calls it; a screen asks the server (feed-page.ts).
export async function fetchPosts(client: CoreClient, filters: PhotoFilters): Promise<FeedPost[]> {
  const { data, error } = await client.rpc("feed_posts", feedArgs(filters));
  if (error) throw error;
  return (data ?? []).map(postFromRow);
}

/** One photograph, for its own page. Null when the member may not see it or it does not exist. */
export async function fetchPhoto(client: CoreClient, id: string): Promise<FeedCard | null> {
  const { data, error } = await client.rpc("feed_photos", { p_photo_id: id, p_limit: 1 });
  if (error) throw error;
  const row = (data ?? []).find((each) => each.id === id);
  return row ? cardFromFeedRow(row) : null;
}

/** What every list of posts does with a page read again: whatever did not change stays the very same object, addresses included. */
export const postsReadAgain = (before: unknown, now: unknown) => replaceEqualDeep(before, keepLinks(before as FeedPost[] | undefined, now as FeedPost[]));

export function postsQueryOptions(ask: AskServer, filters: FeedFilters) {
  return queryOptions({
    queryKey: photoFiltersKey(filters),
    queryFn: () => fetchFeedPage(ask, filters),
    structuralSharing: postsReadAgain,
  });
}

/** A page of posts somebody has already read, and when. While it is fresh it is shown without asking again. */
export type PostsInHand = { posts: readonly FeedPost[]; readAt: number };

export function usePosts(ask: AskServer | null, filters: FeedFilters, inHand?: PostsInHand) {
  return useQuery({
    ...postsQueryOptions(ask as AskServer, filters),
    // A reader that is off may share its list with one that is on. With no way to read of its own, it leaves the other's alone when the
    // list is read again.
    ...(ask ? {} : { queryFn: undefined }),
    enabled: Boolean(ask),
    ...(inHand ? { initialData: [...inHand.posts], initialDataUpdatedAt: inHand.readAt } : {}),
  });
}

export function profileQueryOptions(client: CoreClient, userId: string | null) {
  return queryOptions({
    queryKey: ["profile", userId] as const,
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await client.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useProfile(client: CoreClient, userId: string | null) {
  return useQuery(profileQueryOptions(client, userId));
}

export function notificationsQueryOptions(client: CoreClient, userId: string | null, kinds: readonly string[]) {
  return queryOptions({
    queryKey: ["notifications", userId, kinds] as const,
    enabled: Boolean(userId),
    queryFn: () => (userId ? fetchNotices(client, kinds) : Promise.resolve([])),
  });
}

export function useNotifications(client: CoreClient, userId: string | null, kinds: readonly string[]) {
  return useQuery(notificationsQueryOptions(client, userId, kinds));
}

export function pendingProfilesQueryOptions(client: CoreClient, schoolNumber?: string | null) {
  return queryOptions({
    queryKey: ["pending-profiles", schoolNumber ?? null] as const,
    queryFn: async () => {
      const { data, error } = await client.rpc("pending_members", { p_school_number: schoolNumber ?? null });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePendingProfiles(client: CoreClient, schoolNumber?: string | null) {
  return useQuery(pendingProfilesQueryOptions(client, schoolNumber));
}

export function heldPhotosQueryOptions(client: CoreClient) {
  return queryOptions({
    queryKey: ["held-photos"] as const,
    queryFn: async () => {
      const { data, error } = await client.rpc("held_photos");
      if (error) throw error;
      return cardsFromHeldRows(data ?? []);
    },
  });
}

export function useHeldPhotos(client: CoreClient | null) {
  return useQuery({
    ...heldPhotosQueryOptions(client as CoreClient),
    enabled: Boolean(client),
  });
}
