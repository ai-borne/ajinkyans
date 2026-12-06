import { AwsClient } from "aws4fetch";
import { SIGNED_URL_SECONDS } from "@ajinkyans/core";
import type { CloudflareEnv } from "./env";

export function photoObjectKeys(id: string) {
  return {
    display: `photos/${id}/display.webp`,
    master: `photos/${id}/master.webp`,
  };
}

export async function signedGetUrl(env: CloudflareEnv, key: string): Promise<string | null> {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    return null;
  }
  const client = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  url.pathname = `/${env.R2_BUCKET_NAME}/${key}`;
  url.searchParams.set("X-Amz-Expires", String(SIGNED_URL_SECONDS));
  const signed = await client.sign(new Request(url, { method: "GET" }), { aws: { signQuery: true } });
  return signed.url;
}
