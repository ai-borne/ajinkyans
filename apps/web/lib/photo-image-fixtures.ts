import { photoVersion } from "@ajinkyans/core";
import { servePhotoImage, type ImageViewer, type PhotoKeyRow } from "./photo-image.ts";
import { memberKeeping } from "./photo-keeping.ts";
import { photoObjectKeys, type StoredPhoto } from "./r2.ts";

export const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
export const memberId = "11111111-1111-4111-8111-111111111111";
export const uploaderId = "22222222-2222-4222-8222-222222222222";
export const keys = photoObjectKeys(id);
export const updatedAt = "2026-12-18T10:00:00.123456+00:00";
export const version = photoVersion(updatedAt)!;
export const row: PhotoKeyRow = { display_key: keys.display, thumb_key: keys.thumb, master_key: keys.master, updated_at: updatedAt, uploader_id: uploaderId };
export const NEVER_BY_THE_BROWSER = "private, no-store";

export function stored(text: string, etag = '"tag-1"'): StoredPhoto {
  return { body: new Response(text).body!, etag, size: text.length };
}

export type Calls = { lookups: string[]; reads: string[] };

export function setup(options: {
  rows?: Record<string, PhotoKeyRow | null>;
  objects?: Record<string, StoredPhoto | null>;
  readError?: boolean;
  lookupError?: boolean;
}) {
  const calls: Calls = { lookups: [], reads: [] };
  const viewer: ImageViewer = {
    findPhoto: async (photoId) => {
      calls.lookups.push(photoId);
      if (options.lookupError) throw new Error("database");
      return options.rows?.[photoId] ?? null;
    },
    keeping: memberKeeping(memberId),
  };
  const read = async (key: string) => {
    calls.reads.push(key);
    if (options.readError) throw new Error("storage");
    return options.objects?.[key] ?? null;
  };
  return { calls, viewer, read };
}

export function get(path: string, headers: Record<string, string> = {}) {
  return new Request(`https://example.test${path}`, { headers });
}

export async function serve(
  request: Request,
  photoId: string,
  variant: string,
  world: ReturnType<typeof setup>,
  viewer: ImageViewer | Response = world.viewer,
  allowed?: readonly string[],
) {
  return servePhotoImage({ request, id: photoId, variant, viewer, read: world.read, ...(allowed ? { allowed } : {}) });
}

