import { env } from "cloudflare:workers";
import { captainReviewEnabled } from "./captain-review";

export type CloudflareEnv = typeof env;

export function workerEnv(): CloudflareEnv {
  return env;
}

export function configured(env: CloudflareEnv): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}

export function siteUrl(request: Request, env: CloudflareEnv): string {
  if (env.SITE_URL) return env.SITE_URL.replace(/\/$/, "");
  return new URL(request.url).origin;
}

// Whether captains may release held photographs. Off unless CAPTAIN_REVIEW says yes (see captainReviewEnabled).
export function captainReviewOn(env: CloudflareEnv = workerEnv()): boolean {
  return captainReviewEnabled(env.CAPTAIN_REVIEW);
}
