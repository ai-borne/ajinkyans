import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "ajinkyans",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      PHOTOS_BUCKET: bindings.r2({ name: "ajinkyans-photos" }),
      AI: bindings.ai({ dev: { remote: true } }),
      SUPABASE_URL: bindings.secret(),
      SUPABASE_ANON_KEY: bindings.secret(),
      SUPABASE_SERVICE_ROLE_KEY: bindings.secret(),
      FOUNDER_EMAILS: bindings.secret(),
      IP_HASH_SALT: bindings.secret(),
      TURNSTILE_SECRET: bindings.secret(),
      TURNSTILE_HOSTNAMES: bindings.secret(),
      TURNSTILE_SITE_KEY: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      RESEND_FROM: bindings.secret(),
      R2_ACCOUNT_ID: bindings.secret(),
      R2_ACCESS_KEY_ID: bindings.secret(),
      R2_SECRET_ACCESS_KEY: bindings.secret(),
      R2_BUCKET_NAME: bindings.secret(),
      SITE_URL: bindings.secret(),
      GLANCE_TOKEN_SECRET: bindings.secret(),
      CAPTAIN_REVIEW: bindings.secret(),
    },
  }),
});
