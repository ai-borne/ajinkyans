import { cache } from "react";
import { readPhotoPage } from "./photo-read";
import { memberSession } from "./viewer";

// One photograph for its own page, read through the member's own session (see readPhotoPage). The layout and the page both
// ask, and one request reads it once. Nothing is asked for a signed-out visitor.
export const loadPhoto = cache(async function loadPhoto(id: string) {
  const session = await memberSession();
  return session?.identity ? readPhotoPage(session.supabase, id) : null;
});
