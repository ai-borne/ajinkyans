import { FIRST_PHOTOS_TIMEOUT_MS } from "@ajinkyans/core";
import { fetchPhotos, type CoreClient, type FeedCard } from "@ajinkyans/core/client";

/**
 * One photograph for its own page, read through the member's own session so the database's rules decide what comes back.
 * One call: the card already carries the uploader's name and the tagged members' names (names only, never a school
 * number on the page), the files' time and size, whether it is held, and its likes. It is null when the member may not
 * see it, when it does not exist, or when the call fails.
 */
export async function readPhotoPage(client: CoreClient, id: string): Promise<FeedCard | null> {
  try {
    return (await fetchPhotos(client, { photoId: id })).find((card) => card.id === id) ?? null;
  } catch {
    return null;
  }
}

/**
 * The Feed's first page, or one batch's, read through the member's own session so the database's rules decide what comes
 * back. It is null when the read fails or takes too long: the browser then reads the page itself, as it does after a tap.
 */
export async function readFirstPhotos(client: CoreClient, batchYear: number | null, limitMs = FIRST_PHOTOS_TIMEOUT_MS): Promise<FeedCard[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<null>((resolve) => (timer = setTimeout(resolve, limitMs, null)));
  try {
    return await Promise.race([fetchPhotos(client, { batchYear }), tooLong]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
