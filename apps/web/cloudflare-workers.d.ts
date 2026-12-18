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
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
  SITE_URL: string;
  GLANCE_TOKEN_SECRET: string;
  // Whether captains may release held photographs. Unset means off.
  CAPTAIN_REVIEW?: string;
  AI?: {
    run: (model: "@cf/cloudflare/clef-flash", input: Record<string, unknown>) => Promise<unknown>;
  };
};

declare module "cloudflare:workers" {
  export const env: CloudflareEnv;
  export function waitUntil(promise: Promise<unknown>): void;
}
