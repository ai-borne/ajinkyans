import { PHOTO_IMAGE_CACHE_SECONDS, isPhotoImageVariant, photoIdPattern, type PhotoImageVariant } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { imageContentType, photoObjectKeys, storedDisplayKey, type StoredPhoto } from "./r2";
import { json } from "./responses";

export type PhotoKeyRow = { display_key: string; thumb_key: string | null; master_key: string };

// The signed-in member's view of the database. It only returns photographs that member may see.
export type ImageViewer = { findPhoto: (id: string) => Promise<PhotoKeyRow | null> };

// A stored key is served only if it is exactly the key built from the photograph's id.
// A thumbnail that does not exist yet is stood in for by the display file, and the caller is told.
export function resolveImageKey(
  id: string,
  variant: PhotoImageVariant,
  row: PhotoKeyRow,
): { key: string; standIn: boolean } | null {
  const keys = photoObjectKeys(id);
  if (variant === "master") return row.master_key === keys.master ? { key: keys.master, standIn: false } : null;
  const displayKey = storedDisplayKey(id, row.display_key);
  if (variant === "display") return displayKey ? { key: displayKey, standIn: false } : null;
  if (row.thumb_key == null) return displayKey ? { key: displayKey, standIn: true } : null;
  return row.thumb_key === keys.thumb ? { key: keys.thumb, standIn: false } : null;
}

function bareTag(tag: string): string {
  return tag.trim().replace(/^W\//, "").replace(/^"(.*)"$/, "$1");
}

// If-None-Match compares tags weakly. A tag that is only quotes or spaces matches nothing.
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header || !bareTag(etag)) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((candidate) => bareTag(candidate) !== "" && bareTag(candidate) === bareTag(etag));
}

function quoted(etag: string): string {
  return /^(W\/)?"/.test(etag) ? etag : `"${etag}"`;
}

function notFound() {
  return json({ error: apiErrors.notFound }, 404);
}

export async function servePhotoImage(input: {
  request: Request;
  id: string;
  variant: string;
  // A Response here is the sign-in refusal, returned as it is.
  viewer: ImageViewer | Response;
  read: (key: string) => Promise<StoredPhoto | null>;
}): Promise<Response> {
  const { request, id, variant, viewer, read } = input;
  if (viewer instanceof Response) return viewer;
  if (!isPhotoImageVariant(variant) || !photoIdPattern.test(id)) return json({ error: apiErrors.badPhotoRequest }, 400);
  try {
    const row = await viewer.findPhoto(id);
    if (!row) return notFound();
    const resolved = resolveImageKey(id, variant, row);
    const type = resolved ? imageContentType(resolved.key) : null;
    if (!resolved || !type) return notFound();
    const object = await read(resolved.key);
    if (!object) return notFound();

    const headers = new Headers({
      // Private: only this member's browser may keep it. A stand-in must be checked every time, so it can be replaced.
      "Cache-Control": resolved.standIn ? "private, no-cache" : `private, max-age=${PHOTO_IMAGE_CACHE_SECONDS}`,
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
    });
    if (object.etag) headers.set("ETag", quoted(object.etag));
    if (object.etag && etagMatches(request.headers.get("if-none-match"), object.etag)) {
      await object.body.cancel().catch(() => undefined);
      return new Response(null, { status: 304, headers });
    }
    headers.set("Content-Type", type);
    if (object.size != null) headers.set("Content-Length", String(object.size));
    return new Response(object.body, { status: 200, headers });
  } catch {
    return json({ error: apiErrors.imageFailed }, 503);
  }
}
