import { env } from "cloudflare:workers";
import { siteAddress } from "./site-address";

export type CloudflareEnv = typeof env;

export function workerEnv(): CloudflareEnv {
  return env;
}

export function configured(env: CloudflareEnv): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

export function siteUrl(request: Request, env: CloudflareEnv): string {
  return siteAddress(request.url, env.SITE_URL);
}
