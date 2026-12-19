import { queryOptions, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Occasion, PhotoHouse } from "./database";
import { feedArgs, type FeedCursor } from "./feed-query";
import { withPhotoVersions } from "./photo-versions";

export type CoreClient = SupabaseClient<Database>;

export type PhotoFilters = {
  batchYear?: number | null;
  decade?: number | null;
  house?: PhotoHouse | null;
  occasion?: Occasion | null;
  schoolNumber?: string | null;
  cursor?: FeedCursor | null;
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
  ] as const;
}

// One page of the Feed (or of a Batch page, which is the Feed filtered to one year), newest posted first.
export async function fetchPhotos(client: CoreClient, filters: PhotoFilters) {
  const { data, error } = await client.rpc("feed_photos", feedArgs(filters));
  if (error) throw error;
  return withPhotoVersions(client, data ?? []);
}

export function photosQueryOptions(client: CoreClient, filters: PhotoFilters) {
  return queryOptions({
    queryKey: photoFiltersKey(filters),
    queryFn: () => fetchPhotos(client, filters),
  });
}

export function usePhotos(client: CoreClient | null, filters: PhotoFilters) {
  return useQuery({
    ...photosQueryOptions(client as CoreClient, filters),
    enabled: Boolean(client),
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

export function notificationsQueryOptions(client: CoreClient, userId: string | null) {
  return queryOptions({
    queryKey: ["notifications", userId] as const,
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await client
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useNotifications(client: CoreClient, userId: string | null) {
  return useQuery(notificationsQueryOptions(client, userId));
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
      return withPhotoVersions(client, data ?? []);
    },
  });
}

export function useHeldPhotos(client: CoreClient | null) {
  return useQuery({
    ...heldPhotosQueryOptions(client as CoreClient),
    enabled: Boolean(client),
  });
}
