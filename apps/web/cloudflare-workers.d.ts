type CloudflareEnv = {
  ASSETS: Fetcher;
  PHOTOS_BUCKET: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  FOUNDER_EMAILS: string;
  IP_HASH_SALT: string;
  TURNSTILE_SECRET: string;
  TURNSTILE_HOSTNAMES: string;
  TURNSTILE_SITE_KEY: string;
  RESEND_API_KEY: string;
  RESEND_FROM: string;
  SITE_URL: string;
  GLANCE_TOKEN_SECRET: string;
  PHOTO_LINK_SECRET?: string;
  APPLE_SIGN_IN?: string;
  APPLE_CLIENT_SECRET?: string;
  ERASE_STRAY_FILES?: string;
  SERVER_TIMING?: string;
  SENTRY_DSN?: string;
  DIAGNOSTICS_PER_ADDRESS?: import("./lib/diagnostics-limit").Limiter;
  DIAGNOSTICS_IN_ALL?: import("./lib/diagnostics-limit").Limiter;
  PHOTOGRAPHS_OPENED?: import("./lib/diagnostics-limit").Limiter;
  REQUESTS_REFUSED?: import("./lib/diagnostics-limit").Limiter;
  ALERTS?: import("./lib/diagnostics-limit").Limiter;
  AI?: {
    run: (model: "@cf/cloudflare/clef-flash", input: Record<string, unknown>) => Promise<unknown>;
  };
};

declare module "cloudflare:workers" {
  export const env: CloudflareEnv;
  export function waitUntil(promise: Promise<unknown>): void;
}
