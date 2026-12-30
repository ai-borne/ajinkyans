import type { CloudflareEnv } from "./env";
import { timed } from "./server-timing";
import { legacyDisplayKey, legacyMasterKey, photoObjectKeys } from "@ajinkyans/core";

// The names themselves are in packages/core (photo-keys), beside the tests that hold the database to them.
export { legacyDisplayKey, legacyMasterKey, photoObjectKeys };

// Written once the repair command has turned a photograph, so a rerun cannot turn it again. It is not one of the
// photograph's pictures, so it is not in photoObjectKeys: nothing that lists, serves or removes pictures can reach it.
export function orientationFixKey(id: string): string {
  return `photos/${id}/orientation-fix.json`;
}

// How a master is encoded, from its key alone: a file never chooses its own type.
export type MasterFormat = "jpeg" | "webp";
export function masterFormatOf(key: string): MasterFormat | null {
  const ending = /\.(jpg|webp)$/.exec(key)?.[1];
  return ending === "jpg" ? "jpeg" : ending === "webp" ? "webp" : null;
}

// The stored master key if it is one built from this id, otherwise nothing.
export function storedMasterKey(id: string, stored: string): string | null {
  return [photoObjectKeys(id).master, legacyMasterKey(id)].find((key) => key === stored) ?? null;
}

// The stored display key if it is one built from this id, otherwise nothing.
export function storedDisplayKey(id: string, stored: string): string | null {
  return [photoObjectKeys(id).display, legacyDisplayKey(id)].find((key) => key === stored) ?? null;
}

// Every file a photograph may have in storage: its three pictures, the WebP display and master copies older photographs
// still have, and the repair marker. Built from the id alone, so whatever deletes a photograph's files can never be pointed elsewhere.
export function photoFileKeys(id: string): string[] {
  const { thumb, display, master } = photoObjectKeys(id);
  return [thumb, display, legacyDisplayKey(id), master, legacyMasterKey(id), orientationFixKey(id)];
}

const IMAGE_TYPES = { jpg: "image/jpeg", webp: "image/webp" } as const;

// The type a stored picture is served as. It comes from the key and only the key, so a file can never choose its own.
export function imageContentType(key: string): string | null {
  const ending = /\.(jpg|webp)$/.exec(key)?.[1] as keyof typeof IMAGE_TYPES | undefined;
  return ending ? IMAGE_TYPES[ending] : null;
}

// What a key may be stored as: a picture type, or the one marker file the repair command writes. The marker is never
// served. Any other key is refused, before anything is written.
export function storedContentType(key: string): string {
  const type = imageContentType(key) ?? (/^photos\/[\w-]+\/orientation-fix\.json$/.test(key) ? "application/json" : null);
  if (!type) throw new Error("storage");
  return type;
}

// The Worker reaches storage only through the bucket bound to it: no key, no signing, no trip over the web. Named in
// Server-Timing so these numbers can be told from the ones measured while the Worker used the signed web API ("s3").
export const PATH_BINDING = "binding";

// Cloudflare documents no retry of its own for the binding, so a failed call is tried once more. Every call is safe to
// repeat: a write puts the same bytes under the same key, and a file already gone counts as deleted. Each try is a
// Worker subrequest, which account deletion counts (lib/account-delete.ts).
export const R2_ATTEMPTS = 2;

// The bucket deletes at most this many keys in one call.
export const R2_DELETE_BATCH = 1000;
/** As many photographs as one such call holds, each with every file it may have. */
export const PHOTOS_PER_ROUND = Math.floor(R2_DELETE_BATCH / photoFileKeys("0").length);

async function attempt<T>(call: () => Promise<T>): Promise<T> {
  for (let tried = 1; tried < R2_ATTEMPTS; tried += 1) {
    try {
      return await call();
    } catch {
      // Tried again below; the last try's error is the one the caller sees.
    }
  }
  return call();
}

export async function putPhotoObject(env: CloudflareEnv, key: string, body: Uint8Array): Promise<void> {
  const contentType = storedContentType(key);
  await timed("r2-write", PATH_BINDING, () => attempt(() => env.PHOTOS_BUCKET.put(key, body, { httpMetadata: { contentType } })));
}

// What is read from the bucket, named here so it type-checks the same with or without the generated Cloudflare types.
type BoundObject = { body: ReadableStream<Uint8Array>; httpEtag: string; size: number };

export type StoredPhoto = { body: ReadableStream<Uint8Array>; etag: string; size: number | null };

// Reads one stored picture on the server. Null means there is no such object. Any other failure is thrown.
export async function getPhotoObject(env: CloudflareEnv, key: string): Promise<StoredPhoto | null> {
  const object = await timed<BoundObject | null>("r2-read", PATH_BINDING, () => attempt(() => env.PHOTOS_BUCKET.get(key)));
  return object ? { body: object.body, etag: object.httpEtag, size: object.size } : null;
}

/** Where every photograph's files are. */
export const PHOTOS_FOLDER = "photos/";
export type ListedObject = { key: string; uploaded: Date };

/** The next page of photographs' files after a name, in the order of their names. */
export async function listPhotoObjects(env: CloudflareEnv, after: string): Promise<{ objects: ListedObject[]; truncated: boolean }> {
  const page = await timed<{ objects: ListedObject[]; truncated: boolean }>("r2-list", PATH_BINDING, () =>
    attempt(() => env.PHOTOS_BUCKET.list({ prefix: PHOTOS_FOLDER, startAfter: after })),
  );
  return { objects: page.objects, truncated: page.truncated };
}

// Deletes every key, or fails. A key that is already gone counts as deleted, so a second try after a failure is safe.
export async function deletePhotoObjects(env: CloudflareEnv, keys: string[]): Promise<void> {
  for (let from = 0; from < keys.length; from += R2_DELETE_BATCH) {
    const group = keys.slice(from, from + R2_DELETE_BATCH);
    await timed("r2-delete", PATH_BINDING, () => attempt(() => env.PHOTOS_BUCKET.delete(group)));
  }
}
