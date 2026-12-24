import { devicePhotoName, type DevicePhoto } from "@ajinkyans/core";
import type { StoredPhoto } from "./r2";
import { timed } from "./server-timing";
import { SITE_ORIGIN } from "./site-origin";

// Small copies of photographs kept in the Cloudflare data centre nearest the members, so the next member there is sent one
// without a trip to storage. A copy is named by its size, photograph and version and by nothing else: it says nothing about who
// asked, and a changed photograph has a new name. This store decides nothing about who may see a picture. The image route looks
// here only after a signed link was accepted or the database said yes. The cache has a name of its own, so no address on the
// site, typed or linked, is ever answered from it. The original and the family link's pictures are never put here.

/** How long a copy stays without being asked for again. Only a guess at what is useful: its name is what keeps it right. */
export const EDGE_PHOTO_SECONDS = 24 * 60 * 60;
const CACHE_NAME = "member-photos-v1";
const TYPES: readonly string[] = ["image/jpeg", "image/webp"];

/** A stored picture with the type it is served as, which was decided from its key in storage. */
export type PhotoCopy = StoredPhoto & { type: string };

export type EdgePhotos = {
  /** The kept copy, or null when there is none or the cache cannot be read. */
  find: (photo: DevicePhoto) => Promise<PhotoCopy | null>;
  /** Keeps a copy while it is being sent, and gives back the one to send. */
  keep: (photo: DevicePhoto, copy: PhotoCopy) => PhotoCopy;
};

/** The two calls used here of Cloudflare's Cache API. */
export type EdgeCache = {
  match: (key: string) => Promise<Response | undefined>;
  put: (key: string, response: Response) => Promise<void>;
};

const address = (photo: DevicePhoto) => new URL(devicePhotoName(photo), SITE_ORIGIN).href;

function readCopy(kept: Response | undefined): PhotoCopy | null {
  const type = kept?.headers.get("content-type") ?? "";
  if (!kept?.body || kept.status !== 200 || !TYPES.includes(type)) return null;
  const size = Number(kept.headers.get("content-length"));
  return { body: kept.body, etag: kept.headers.get("etag") ?? "", size: size > 0 ? size : null, type };
}

function toKeep(body: PhotoCopy["body"], { etag, size, type }: PhotoCopy): Response {
  const headers = new Headers({ "Cache-Control": `public, max-age=${EDGE_PHOTO_SECONDS}`, "Content-Type": type });
  if (etag) headers.set("ETag", etag);
  if (size != null) headers.set("Content-Length", String(size));
  return new Response(body, { headers });
}

// The cache only ever saves time, so any failure in it is the same as not having the copy.
export function edgePhotos(caches: { open: (name: string) => Promise<EdgeCache> }, background: (work: Promise<unknown>) => void): EdgePhotos {
  return {
    find: (photo) =>
      timed("edge-read", "", async () => {
        try {
          const cache = await caches.open(CACHE_NAME);
          return readCopy(await cache.match(address(photo)));
        } catch {
          return null;
        }
      }),
    keep: (photo, copy) => {
      const [sent, kept] = copy.body.tee();
      const save = async () => {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(address(photo), toKeep(kept, copy));
        } catch {
          // Let go of the second stream, so the member's picture is not held back by it.
          await kept.cancel().catch(() => undefined);
        }
      };
      background(save());
      return { ...copy, body: sent };
    },
  };
}

/** The store on Cloudflare. `background` finishes saving a copy after the member has been answered. */
export const memberEdgePhotos = (background: (work: Promise<unknown>) => void): EdgePhotos => edgePhotos({ open: (name) => caches.open(name) }, background);
