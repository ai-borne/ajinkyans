import {
  PHOTO_IMAGE_IMMUTABLE_SECONDS,
  PHOTO_IMAGE_VARIANTS,
  photoIdPattern,
  photoVersion,
  photoVersionPattern,
  type PhotoImageVariant,
} from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { imageContentType, photoObjectKeys, storedDisplayKey, storedMasterKey, type StoredPhoto } from "./r2";
import { json } from "./responses";

export type PhotoKeys = { display_key: string; thumb_key: string | null; master_key: string };

// updated_at is the photograph's version. It is read in the same query that checks who may see the photograph.
export type PhotoKeyRow = PhotoKeys & { updated_at: string | null };

// The signed-in member's view of the database. It only returns photographs that member may see.
export type ImageViewer = { findPhoto: (id: string) => Promise<PhotoKeyRow | null> };

// A stored key is served only if it is exactly the key built from the photograph's id.
// A thumbnail that does not exist yet is stood in for by the display file, and the caller is told.
export function resolveImageKey(
  id: string,
  variant: PhotoImageVariant,
  row: PhotoKeys,
): { key: string; standIn: boolean } | null {
  const keys = photoObjectKeys(id);
  if (variant === "master") {
    const masterKey = storedMasterKey(id, row.master_key);
    return masterKey ? { key: masterKey, standIn: false } : null;
  }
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

// The id must be a UUID and the copy one on the list this route serves. Checked before anything is looked up.
export function validImageRequest(id: string, variant: string, allowed: readonly string[]): variant is PhotoImageVariant {
  return photoIdPattern.test(id) && allowed.includes(variant) && (PHOTO_IMAGE_VARIANTS as readonly string[]).includes(variant);
}

// The version the address carries: exactly one ?v=, digits only. Anything else counts as no version.
function requestedVersion(request: Request): string | null {
  const given = new URL(request.url).searchParams.getAll("v");
  return given.length === 1 && photoVersionPattern.test(given[0]!) ? given[0]! : null;
}

// A file is kept for a year only when the address names the photograph's CURRENT version. Then the file at that
// address can never go out of date, because changing the files changes the version, which changes the address.
// Anything else (no version, an old or invented one, a photograph with no version, a stand-in) makes the browser
// check again every time with its tag, so a wrong address can never fix a wrong file in the browser's cache.
function cacheControl(request: Request, row: PhotoKeyRow, standIn: boolean): string {
  const asked = requestedVersion(request);
  const current = photoVersion(row.updated_at);
  const keepable = !standIn && asked != null && asked === current;
  return keepable ? `private, max-age=${PHOTO_IMAGE_IMMUTABLE_SECONDS}, immutable` : "private, no-cache";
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
  // The copies this route serves. The member route serves all of them, the family link's only some.
  allowed?: readonly string[];
}): Promise<Response> {
  const { request, id, variant, viewer, read, allowed = PHOTO_IMAGE_VARIANTS } = input;
  if (viewer instanceof Response) return viewer;
  if (!validImageRequest(id, variant, allowed)) return json({ error: apiErrors.badPhotoRequest }, 400);
  try {
    const row = await viewer.findPhoto(id);
    if (!row) return notFound();
    const resolved = resolveImageKey(id, variant, row);
    const type = resolved ? imageContentType(resolved.key) : null;
    if (!resolved || !type) return notFound();
    const object = await read(resolved.key);
    if (!object) return notFound();

    const headers = new Headers({
      // Private: only this viewer's browser may keep it.
      "Cache-Control": cacheControl(request, row, resolved.standIn),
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
