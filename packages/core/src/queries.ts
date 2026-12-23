import { queryOptions, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Occasion, PhotoHouse } from "./database";
import { cardFromFeedRow, cardsFromHeldRows, type FeedCard } from "./feed-card";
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
  // Only that member's photographs (Me), or only that photograph (its own page). The database still decides who may see it.
  uploaderId?: string | null;
  photoId?: string | null;
};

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
    filters.photoId ?? null,
  ] as const;
}

// One page of the Feed (or of a Batch page, which is the Feed filtered to one year, or Me, which is it filtered to one
// member), newest posted first. One call: each row already carries its files' time, its size and its likes.
export async function fetchPhotos(client: CoreClient, filters: PhotoFilters) {
  const { data, error } = await client.rpc("feed_photos", feedArgs(filters));
  if (error) throw error;
  return (data ?? []).map(cardFromFeedRow);
}

export function photosQueryOptions(client: CoreClient, filters: PhotoFilters) {
  return queryOptions({
    queryKey: photoFiltersKey(filters),
    queryFn: () => fetchPhotos(client, filters),
  });
}

/** A page of photographs somebody has already read, and when. While it is fresh it is shown without asking again. */
export type PhotosInHand = { photos: readonly FeedCard[]; readAt: number };

export function usePhotos(client: CoreClient | null, filters: PhotoFilters, inHand?: PhotosInHand) {
  return useQuery({
    ...photosQueryOptions(client as CoreClient, filters),
    enabled: Boolean(client),
    ...(inHand ? { initialData: [...inHand.photos], initialDataUpdatedAt: inHand.readAt } : {}),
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
      let query = client
        .from("profiles")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(50);
      if (schoolNumber) query = query.eq("school_number", schoolNumber);
      const { data, error } = await query;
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
