import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "ajinkyans",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Local development uses the real private bucket, through your Cloudflare sign-in, so the photographs in the database
      // have their files. Without this it would be an empty bucket on disk. Deployed, the binding is always the real one.
      PHOTOS_BUCKET: bindings.r2({ name: "ajinkyans-photos", dev: { remote: true } }),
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
      SITE_URL: bindings.secret(),
      GLANCE_TOKEN_SECRET: bindings.secret(),
      SERVER_TIMING: bindings.secret(),
    },
  }),
});
