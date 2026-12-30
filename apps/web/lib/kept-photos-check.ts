import { KEPT_PHOTOS_QUESTION } from "@ajinkyans/core";
import { askGonePhotos } from "@ajinkyans/core/client";
import type { DevicePhotos } from "./device-photos";

type World = { photos: Pick<DevicePhotos, "ids" | "forget">; ask: (path: string, init: RequestInit) => Promise<Response> };

/**
 * Asks the server which of the photographs kept on this device the member may not see any more, one question after the other, and wipes
 * those. Only a clear answer wipes anything. True when every question had one; otherwise the rest is for the next time.
 */
export async function checkKeptPhotos({ photos, ask }: World): Promise<boolean> {
  const kept = await photos.ids();
  for (let from = 0; from < kept.length; from += KEPT_PHOTOS_QUESTION.ids) {
    const gone = await askGonePhotos(ask, kept.slice(from, from + KEPT_PHOTOS_QUESTION.ids));
    if (!gone) return false;
    if (gone.length > 0) await photos.forget(...gone);
  }
  return true;
}
