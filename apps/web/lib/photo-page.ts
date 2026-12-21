import { createSupabaseServer } from "./http";
import { readPhotoPage } from "./photo-read";

// One photograph for its own page, read through the member's own session (see readPhotoPage).
export async function loadPhoto(id: string, role: string) {
  const supabase = await createSupabaseServer();
  return supabase ? readPhotoPage(supabase, id, role) : null;
}
