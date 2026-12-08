import { AwsClient } from "aws4fetch";
import { SIGNED_URL_SECONDS } from "@ajinkyans/core";
import type { CloudflareEnv } from "./env";

export function photoObjectKeys(id: string) {
  return {
    display: `photos/${id}/display.webp`,
    master: `photos/${id}/master.webp`,
  };
}

export function remoteR2Configured(env: CloudflareEnv): boolean {
  return Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET_NAME);
}

function r2Client(env: CloudflareEnv) {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
}

function objectUrl(env: CloudflareEnv, key: string) {
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  url.pathname = `/${env.R2_BUCKET_NAME}/${key}`;
  return url;
}

export async function putPhotoObject(env: CloudflareEnv, key: string, body: Uint8Array): Promise<void> {
  if (!remoteR2Configured(env)) {
    await env.PHOTOS_BUCKET.put(key, body, { httpMetadata: { contentType: "image/webp" } });
    return;
  }
  const payload = new ArrayBuffer(body.byteLength);
  new Uint8Array(payload).set(body);
  const response = await r2Client(env).fetch(objectUrl(env, key), {
    method: "PUT",
    body: payload,
    headers: { "content-type": "image/webp" },
  });
  if (!response.ok) throw new Error("storage");
}

export async function deletePhotoObjects(env: CloudflareEnv, keys: string[]): Promise<void> {
  if (!remoteR2Configured(env)) {
    await env.PHOTOS_BUCKET.delete(keys);
    return;
  }
  await Promise.all(keys.map((key) => r2Client(env).fetch(objectUrl(env, key), { method: "DELETE" })));
}

export async function signedGetUrl(env: CloudflareEnv, key: string): Promise<string | null> {
  if (!remoteR2Configured(env)) return null;
  const url = objectUrl(env, key);
  url.searchParams.set("X-Amz-Expires", String(SIGNED_URL_SECONDS));
  const signed = await r2Client(env).sign(new Request(url, { method: "GET" }), { aws: { signQuery: true } });
  return signed.url;
}
