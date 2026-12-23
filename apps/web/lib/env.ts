import { env, waitUntil } from "cloudflare:workers";
import { siteAddress } from "./site-address";

export type CloudflareEnv = typeof env;

/** Finishes work after the answer has gone, or after the visitor who started it has left. */
export const afterResponse = (work: Promise<unknown>): void => waitUntil(work);

export function workerEnv(): CloudflareEnv {
  return env;
}

export function configured(env: CloudflareEnv): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

export function siteUrl(request: Request, env: CloudflareEnv): string {
  return siteAddress(request.url, env.SITE_URL);
}
