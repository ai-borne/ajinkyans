import { queryOptions, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PHOTO_PAGE_SIZE } from "./constants";
import type { Database, Occasion, PhotoHouse } from "./database";
import type { PhotoCursor } from "./photograph-order";
import { withPhotoVersions } from "./photo-versions";

export type CoreClient = SupabaseClient<Database>;

export type PhotoFilters = {
  batchYear?: number | null;
  decade?: number | null;
  house?: PhotoHouse | null;
  occasion?: Occasion | null;
  schoolNumber?: string | null;
  cursor?: PhotoCursor | null;
};

export function photoFiltersKey(filters: PhotoFilters) {
  return [
    "photos",
    filters.batchYear ?? null,
    filters.decade ?? null,
    filters.house ?? null,
    filters.occasion ?? null,
    filters.schoolNumber ?? null,
    filters.cursor?.captureOn ?? null,
    filters.cursor?.createdAt ?? null,
    filters.cursor?.id ?? null,
  ] as const;
}

export async function fetchPhotos(client: CoreClient, filters: PhotoFilters) {
  const { data, error } = await client.rpc("search_photos", {
    p_batch: filters.batchYear ?? null,
    p_decade: filters.decade ?? null,
    p_house: filters.house ?? null,
    p_occasion: filters.occasion ?? null,
    p_school_number: filters.schoolNumber ?? null,
    p_cursor_capture_on: filters.cursor?.captureOn ?? null,
    p_cursor_created_at: filters.cursor?.createdAt ?? null,
    p_cursor_id: filters.cursor?.id ?? null,
    p_limit: PHOTO_PAGE_SIZE,
  });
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

export function captainsQueryOptions(client: CoreClient) {
  return queryOptions({
    queryKey: ["captains"] as const,
    queryFn: async () => {
      const { data, error } = await client
        .from("batch_captains")
        .select("*")
        .order("passout_year", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCaptains(client: CoreClient) {
  return useQuery(captainsQueryOptions(client));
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
