import { photoIdPattern, photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { memberFetch } from "./member-fetch";

// The copy of a photograph that sharing sends: the screen-size one. Never the original.
export const SHARED_PHOTO_VARIANT = "display";

// The picture types the server serves, and the ending each one's file takes.
const ENDINGS: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg" };

/** Which photograph to send, and when its files last changed, which its address holds. */
export type PhotoToSend = { photoId: string; updatedAt: string | null };

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * The photograph as a file to send, read with the member's own session from the members' image address, so the
 * server's usual check decides whether this member may have it. It is the address the viewer opened, so a copy already kept
 * on the device is sent as it is. Nothing for an id that is not an id, a refusal, or an
 * answer that is not one of the picture types the server serves.
 */
export async function loadPhotoFile({ photoId, updatedAt }: PhotoToSend, fetcher: Fetch = memberFetch): Promise<File | null> {
  if (!photoIdPattern.test(photoId)) return null;
  try {
    const response = await fetcher(photoImagePath(photoId, SHARED_PHOTO_VARIANT, photoVersion(updatedAt)), { credentials: "include" });
    const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    const ending = ENDINGS[type];
    if (!response.ok || !ending) return null;
    return new File([await response.blob()], `${copy.share.photoFileName}.${ending}`, { type });
  } catch {
    return null;
  }
}
