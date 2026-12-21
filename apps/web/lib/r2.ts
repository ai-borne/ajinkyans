import { AwsClient } from "aws4fetch";
import type { CloudflareEnv } from "./env";
import { timed } from "./server-timing";

export function photoObjectKeys(id: string) {
  return {
    thumb: `photos/${id}/thumb.jpg`,
    display: `photos/${id}/display.jpg`,
    master: `photos/${id}/master.jpg`,
  };
}

// Written once the repair command has turned a photograph, so a rerun cannot turn it again. It is not one of the
// photograph's pictures, so it is not in photoObjectKeys: nothing that lists, serves or removes pictures can reach it.
export function orientationFixKey(id: string): string {
  return `photos/${id}/orientation-fix.json`;
}

// Photographs saved before the display copy became a JPEG keep their lossless WebP display file.
export function legacyDisplayKey(id: string): string {
  return `photos/${id}/display.webp`;
}

// Photographs saved before the master became a high-quality JPEG keep their lossless WebP master.
export function legacyMasterKey(id: string): string {
  return `photos/${id}/master.webp`;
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

// What a key may be stored as: a picture type, or the one marker file the repair command writes. The marker is never served.
function storedContentType(key: string): string | null {
  return imageContentType(key) ?? (/^photos\/[\w-]+\/orientation-fix\.json$/.test(key) ? "application/json" : null);
}

// Which way storage is reached, named in Server-Timing so the two can be compared: the signed web API ("s3") or the
// bucket bound to the worker ("binding").
const PATH_S3 = "s3";
const PATH_BINDING = "binding";

export function remoteR2Configured(env: CloudflareEnv): boolean {
  return Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET_NAME);
}

// A person is waiting on a read or a delete, so it gives up after a couple of quick retries instead of the library's ten.
const READ_RETRIES = 2;

// A remote delete is tried at most this many times (one retry). Each try is a Worker subrequest, which account deletion
// counts against the Workers Free plan's limit (lib/account-delete.ts).
export const R2_DELETE_ATTEMPTS = 2;

// The bound bucket deletes at most this many keys in one call.
export const R2_DELETE_BATCH = 1000;

// The remote bucket deletes one key per request; a Worker keeps only six connections open at once, so no more go at once.
export const R2_DELETES_AT_ONCE = 6;

function r2Client(env: CloudflareEnv, retries?: number) {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
    ...(retries == null ? {} : { retries }),
  });
}

function objectUrl(env: CloudflareEnv, key: string) {
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  url.pathname = `/${env.R2_BUCKET_NAME}/${key}`;
  return url;
}

export async function putPhotoObject(env: CloudflareEnv, key: string, body: Uint8Array): Promise<void> {
  const contentType = storedContentType(key);
  if (!contentType) throw new Error("storage");
  if (!remoteR2Configured(env)) {
    await timed("r2-write", PATH_BINDING, () => env.PHOTOS_BUCKET.put(key, body, { httpMetadata: { contentType } }));
    return;
  }
  const payload = new ArrayBuffer(body.byteLength);
  new Uint8Array(payload).set(body);
  const response = await timed("r2-write", PATH_S3, () =>
    r2Client(env).fetch(objectUrl(env, key), {
      method: "PUT",
      body: payload,
      headers: { "content-type": contentType },
    }),
  );
  if (!response.ok) throw new Error("storage");
}

// What is read from the bound bucket, named here so it type-checks the same with or without the generated Cloudflare types.
type BoundObject = { body: ReadableStream<Uint8Array>; httpEtag: string; size: number };

export type StoredPhoto = { body: ReadableStream<Uint8Array>; etag: string; size: number | null };

// Reads one stored picture on the server. Null means there is no such object. Any other failure is thrown.
export async function getPhotoObject(env: CloudflareEnv, key: string): Promise<StoredPhoto | null> {
  if (!remoteR2Configured(env)) {
    const object = await timed<BoundObject | null>("r2-read", PATH_BINDING, () => env.PHOTOS_BUCKET.get(key));
    if (!object) return null;
    return { body: object.body, etag: object.httpEtag, size: object.size };
  }
  const response = await timed("r2-read", PATH_S3, () =>
    r2Client(env, READ_RETRIES).fetch(objectUrl(env, key), { method: "GET" }),
  );
  if (response.status === 404) return null;
  if (!response.ok || !response.body) throw new Error("storage");
  const length = Number(response.headers.get("content-length"));
  return {
    body: response.body,
    etag: response.headers.get("etag") ?? "",
    size: Number.isFinite(length) && response.headers.has("content-length") ? length : null,
  };
}

function groups<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

// Deletes every key, or fails. A key that is already gone counts as deleted, so a second try after a failure is safe.
export async function deletePhotoObjects(env: CloudflareEnv, keys: string[]): Promise<void> {
  if (!remoteR2Configured(env)) {
    for (const group of groups(keys, R2_DELETE_BATCH)) {
      await timed("r2-delete", PATH_BINDING, () => env.PHOTOS_BUCKET.delete(group));
    }
    return;
  }
  const client = r2Client(env, R2_DELETE_ATTEMPTS - 1);
  for (const group of groups(keys, R2_DELETES_AT_ONCE)) {
    const answers = await Promise.all(
      group.map((key) => timed("r2-delete", PATH_S3, () => client.fetch(objectUrl(env, key), { method: "DELETE" }))),
    );
    if (answers.some((answer) => !answer.ok && answer.status !== 404)) throw new Error("storage");
  }
}
