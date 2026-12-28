import {
  PHOTO_IMAGE_VARIANTS,
  PHOTO_LINK_PARAMS,
  isDevicePhotoVariant,
  photoIdPattern,
  photoVersion,
  photoVersionPattern,
  saysSessionEnded,
  type DevicePhoto,
  type PhotoImageVariant,
} from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import type { EdgePhotos, PhotoCopy } from "./edge-photos";
import type { PhotoKeeping } from "./photo-keeping";
import type { LinkedPhoto } from "./photo-link";
import { imageContentType, photoObjectKeys, storedDisplayKey, storedMasterKey, type StoredPhoto } from "./r2";
import { json, signInRequired } from "./responses";

export type PhotoKeys = { display_key: string; thumb_key: string | null; master_key: string };

// updated_at is the photograph's version. It is read in the same query that checks who may see the photograph.
// Who added it is read only for a member, whose device forgets a blocked member's photographs.
export type PhotoKeyRow = PhotoKeys & { updated_at: string | null; uploader_id?: string | null };

// Whoever is looking: their view of the database, which only returns photographs they may see, and how they may keep one.
export type ImageViewer = { findPhoto: (id: string) => Promise<PhotoKeyRow | null>; keeping: PhotoKeeping };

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
  const given = new URL(request.url).searchParams.getAll(PHOTO_LINK_PARAMS.version);
  return given.length === 1 && photoVersionPattern.test(given[0]!) ? given[0]! : null;
}

// Whether the address names the photograph's CURRENT version and this is that version's own file. Only then can the file at
// that address never go out of date, because changing the files changes the version, which changes the address. No version,
// an old or invented one, a photograph with no version and a stand-in are all not current.
function isCurrent(request: Request, version: string | null, standIn: boolean): boolean {
  const asked = requestedVersion(request);
  return !standIn && asked != null && asked === version;
}

// One picture this member may see: its file, and what the answer says about it.
type Allowed = { key: string; type: string; standIn: boolean; version: string | null; uploaderId: string | null };

// What an accepted link opens: the copy under its usual key, and never the original.
function allowedByLink(id: string, variant: PhotoImageVariant, link: LinkedPhoto | null): Allowed | null {
  if (!link || !isDevicePhotoVariant(variant)) return null;
  const key = photoObjectKeys(id)[variant];
  const type = imageContentType(key);
  return type ? { key, type, standIn: false, ...link } : null;
}

// What the database says this person may see.
async function allowedByDatabase(id: string, variant: PhotoImageVariant, viewer: ImageViewer): Promise<Allowed | null> {
  const row = await viewer.findPhoto(id);
  const resolved = row ? resolveImageKey(id, variant, row) : null;
  const type = resolved ? imageContentType(resolved.key) : null;
  if (!row || !resolved || !type) return null;
  return { ...resolved, type, version: photoVersion(row.updated_at), uploaderId: row.uploader_id ?? null };
}

// The name a picture may be shared under at the edge. The version is the signed one or the database's, never one an address
// made up. The original, a stand-in and a photograph with no version have no name, so they always come from storage.
function edgeName(id: string, variant: PhotoImageVariant, { version, standIn }: Allowed): DevicePhoto | null {
  return isDevicePhotoVariant(variant) && !standIn && version ? { variant, id, version } : null;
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
  // The member route's two short cuts, which the family link does not have: a link already checked against the signed-in
  // member (lib/photo-link.ts), and the copies shared between members (lib/edge-photos.ts).
  link?: LinkedPhoto | null;
  edge?: EdgePhotos;
}): Promise<Response> {
  const { request, id, variant, viewer, read, allowed = PHOTO_IMAGE_VARIANTS, link = null, edge } = input;
  if (viewer instanceof Response) return viewer;
  if (!validImageRequest(id, variant, allowed)) return json({ error: apiErrors.badPhotoRequest }, 400);

  const load = async (photo: Allowed | null) => {
    if (!photo) return null;
    const name = edge ? edgeName(id, variant, photo) : null;
    const shared = name && edge ? await edge.find(name) : null;
    if (shared) return { photo, copy: shared, keep: null };
    const object = await read(photo.key);
    const keep = name && edge ? (copy: PhotoCopy) => edge.keep(name, copy) : null;
    return object ? { photo, copy: { ...object, type: photo.type }, keep } : null;
  };

  try {
    // An older photograph may have no file under the usual key, and then only the database knows what it has.
    const found = (await load(allowedByLink(id, variant, link))) ?? (await load(await allowedByDatabase(id, variant, viewer)));
    if (!found) return notFound();
    const { photo, copy, keep } = found;

    const headers = new Headers({
      ...viewer.keeping({ variant, current: isCurrent(request, photo.version, photo.standIn), uploaderId: photo.uploaderId }),
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
    });
    if (copy.etag) headers.set("ETag", quoted(copy.etag));
    if (copy.etag && etagMatches(request.headers.get("if-none-match"), copy.etag)) {
      await copy.body.cancel().catch(() => undefined);
      return new Response(null, { status: 304, headers });
    }
    headers.set("Content-Type", copy.type);
    if (copy.size != null) headers.set("Content-Length", String(copy.size));
    return new Response((keep ? keep(copy) : copy).body, { status: 200, headers });
  } catch (error) {
    if (saysSessionEnded(error)) return signInRequired();
    return json({ error: apiErrors.imageFailed }, 503);
  }
}
