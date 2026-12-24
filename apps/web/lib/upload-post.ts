import { uploadPostSchema, type Database, type UploadFields, type UploadPost } from "@ajinkyans/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiErrors } from "@/content/api";
import { savedUploadError } from "./upload-gate";

type Refused = { ok: false; status: 400 | 429; error: string };

/** The post an upload says it is in. None at all is allowed, so a page opened before posts still uploads; half of one is not. */
export function readUploadPost(form: FormData): { ok: true; post: UploadPost | null } | { ok: false } {
  const [postKey, position] = [form.get("postKey"), form.get("position")];
  if (postKey === null && position === null) return { ok: true, post: null };
  const parsed = uploadPostSchema.safeParse({ postKey, position });
  return parsed.success ? { ok: true, post: parsed.data } : { ok: false };
}

/**
 * Finds the member's own post for the phone's key, or makes it: the first photograph to arrive does, and the rest join it. The
 * caption is saved there, once. The database works from the session, so nobody can name another member's post.
 */
export async function joinPost(
  client: Pick<SupabaseClient<Database>, "rpc">,
  post: UploadPost,
  fields: Pick<UploadFields, "occasionNote" | "batchYear" | "house" | "occasion">,
): Promise<{ ok: true; postId: string } | Refused> {
  const { data, error } = await client.rpc("join_post", {
    p_post_key: post.postKey,
    p_caption: fields.occasionNote,
    p_batch_year: fields.batchYear,
    p_house: fields.house,
    p_occasion: fields.occasion,
  });
  if (error) return { ok: false, ...savedUploadError(error.code, error.message) };
  return data ? { ok: true, postId: data } : { ok: false, status: 400, error: apiErrors.postGone };
}
