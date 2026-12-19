import { AwsClient } from "aws4fetch";
import type { CloudflareEnv } from "./env";

export function photoObjectKeys(id: string) {
  return {
    thumb: `photos/${id}/thumb.jpg`,
    display: `photos/${id}/display.jpg`,
    master: `photos/${id}/master.webp`,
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

// The stored display key if it is one built from this id, otherwise nothing.
export function storedDisplayKey(id: string, stored: string): string | null {
  return [photoObjectKeys(id).display, legacyDisplayKey(id)].find((key) => key === stored) ?? null;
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

export function remoteR2Configured(env: CloudflareEnv): boolean {
  return Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET_NAME);
}

// A person is waiting on a read, so it gives up after a couple of quick retries instead of the library's ten.
const READ_RETRIES = 2;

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
    await env.PHOTOS_BUCKET.put(key, body, { httpMetadata: { contentType } });
    return;
  }
  const payload = new ArrayBuffer(body.byteLength);
  new Uint8Array(payload).set(body);
  const response = await r2Client(env).fetch(objectUrl(env, key), {
    method: "PUT",
    body: payload,
    headers: { "content-type": contentType },
  });
  if (!response.ok) throw new Error("storage");
}

export type StoredPhoto = { body: ReadableStream<Uint8Array>; etag: string; size: number | null };

// Reads one stored picture on the server. Null means there is no such object. Any other failure is thrown.
export async function getPhotoObject(env: CloudflareEnv, key: string): Promise<StoredPhoto | null> {
  if (!remoteR2Configured(env)) {
    const object = await env.PHOTOS_BUCKET.get(key);
    if (!object) return null;
    return { body: object.body, etag: object.httpEtag, size: object.size };
  }
  const response = await r2Client(env, READ_RETRIES).fetch(objectUrl(env, key), { method: "GET" });
  if (response.status === 404) return null;
  if (!response.ok || !response.body) throw new Error("storage");
  const length = Number(response.headers.get("content-length"));
  return {
    body: response.body,
    etag: response.headers.get("etag") ?? "",
    size: Number.isFinite(length) && response.headers.has("content-length") ? length : null,
  };
}

export async function deletePhotoObjects(env: CloudflareEnv, keys: string[]): Promise<void> {
  if (!remoteR2Configured(env)) {
    await env.PHOTOS_BUCKET.delete(keys);
    return;
  }
  await Promise.all(keys.map((key) => r2Client(env).fetch(objectUrl(env, key), { method: "DELETE" })));
}
