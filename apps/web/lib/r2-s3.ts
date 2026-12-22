import { AwsClient } from "aws4fetch";
import { storedContentType, type StoredPhoto } from "./r2";

// Storage over R2's signed web API, for the repair command (scripts/backfill-thumbnails.ts) and nothing else. That
// command runs in Node on a person's own computer, where there is no Worker and so no bucket binding: a signed request is
// the only way it can reach the files. The Worker never loads this file or holds these keys (lib/storage-boundary.test.ts).

export type R2Credentials = {
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
};

// A person is waiting at the command line, so it gives up after a couple of quick retries instead of the library's ten.
const RETRIES = 2;

function send(credentials: R2Credentials, key: string, init: RequestInit): Promise<Response> {
  const client = new AwsClient({
    accessKeyId: credentials.R2_ACCESS_KEY_ID,
    secretAccessKey: credentials.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
    retries: RETRIES,
  });
  const url = new URL(`https://${credentials.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  url.pathname = `/${credentials.R2_BUCKET_NAME}/${key}`;
  return client.fetch(url, init);
}

export async function putPhotoObjectOverS3(credentials: R2Credentials, key: string, body: Uint8Array): Promise<void> {
  const contentType = storedContentType(key);
  const payload = new ArrayBuffer(body.byteLength);
  new Uint8Array(payload).set(body);
  const response = await send(credentials, key, { method: "PUT", body: payload, headers: { "content-type": contentType } });
  if (!response.ok) throw new Error("storage");
}

// Null means there is no such file. Any other failure is thrown.
export async function getPhotoObjectOverS3(credentials: R2Credentials, key: string): Promise<StoredPhoto | null> {
  const response = await send(credentials, key, { method: "GET" });
  if (response.status === 404) return null;
  if (!response.ok || !response.body) throw new Error("storage");
  const length = response.headers.get("content-length");
  const size = length === null ? null : Number(length);
  return { body: response.body, etag: response.headers.get("etag") ?? "", size: Number.isFinite(size) ? size : null };
}
