import { cache } from "react";
import { createSupabaseServer } from "./http";
import { readPhotoPage } from "./photo-read";

// One photograph for its own page, read through the member's own session (see readPhotoPage). The layout and the page both
// ask, and one request reads it once.
export const loadPhoto = cache(async function loadPhoto(id: string, role: string) {
  const supabase = await createSupabaseServer();
  return supabase ? readPhotoPage(supabase, id, role) : null;
});
