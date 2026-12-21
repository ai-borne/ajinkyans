import { fetchPhotos, type CoreClient } from "@ajinkyans/core/client";
import { canDeletePhoto } from "./photo-access";

/**
 * One photograph for its own page, read through the member's own session so the database's rules decide what comes back.
 * One call: the card already carries the uploader's name and the tagged members' names (names only, never a school
 * number on the page), the files' time and size, whether it is held, and its likes. It is null when the member may not
 * see it, when it does not exist, or when the call fails.
 */
export async function readPhotoPage(client: CoreClient, id: string, role: string) {
  try {
    const photo = (await fetchPhotos(client, { photoId: id })).find((card) => card.id === id);
    return photo ? { photo, canDelete: canDeletePhoto(role) } : null;
  } catch {
    return null;
  }
}
