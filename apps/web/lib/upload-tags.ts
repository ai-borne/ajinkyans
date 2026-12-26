import { DB_ERROR_CODES, MAX_TAGS_PER_PHOTO, type Database } from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportServerError } from "./diagnostics-server";

// The school numbers that come with a new photograph. The photograph is saved first and stays saved, so what becomes of the
// numbers is answered apart, for the member to be told.

export async function saveUploadTags(client: SupabaseClient<Database>, tag: { photoId: string; userId: string; schoolNumbers: string[] }) {
  const { error } = await client
    .from("photo_tags")
    .insert(tag.schoolNumbers.map((schoolNumber) => ({ photo_id: tag.photoId, school_number: schoolNumber, created_by: tag.userId })));
  if (error && error.code !== DB_ERROR_CODES.tagsFull) reportServerError({ area: "tags", step: "save", code: error.code });
  return !error;
}

// For a retry: whether any number sent is not on the saved photograph. If that cannot be read it counts as missing, since adding
// a number that is already there changes nothing.
export async function uploadTagsMissing(client: SupabaseClient<Database>, photoId: string, schoolNumbers: string[]) {
  if (schoolNumbers.length === 0) return false;
  const { data, error } = await client
    .from("photo_tags")
    .select("school_number")
    .eq("photo_id", photoId)
    .in("school_number", schoolNumbers)
    .limit(MAX_TAGS_PER_PHOTO);
  return Boolean(error) || (data?.length ?? 0) < schoolNumbers.length;
}
