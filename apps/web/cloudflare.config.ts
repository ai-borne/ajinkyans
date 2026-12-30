import { bindings, defineConfig, defineWorker, triggers } from "cf/config";
import { OPENED_ALERT, REFUSALS_ALERT } from "./lib/alert-limits.ts";
import { WORKERS_FOLDER } from "./lib/built-files.ts";
import { ALIAS_HOSTS, SITE_HOST } from "./lib/site-origin.ts";
import { ERASURE_SCHEDULE, WATCH_SCHEDULE } from "./lib/timed-jobs.ts";

export default defineConfig({
  worker: defineWorker({
    name: "ajinkyans",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    // Cloudflare makes the DNS record and the certificate for each. worker.ts sends the other names on to the first.
    domains: [SITE_HOST, ...ALIAS_HOSTS],
    // No second public address: it would skip the protection Cloudflare puts in front of the domain.
    workersDev: false,
    // Erases the files of photographs that were removed a while ago (lib/photo-erasure.ts), and looks for what is unusual (lib/watch.ts).
    triggers: [triggers.scheduled({ schedule: ERASURE_SCHEDULE }), triggers.scheduled({ schedule: WATCH_SCHEDULE })],
    previewUrls: false,
    // The app's own log lines and errors are kept. Requests are not: a family link's token is in the path of its address and
    // a sign-in code is in the query. CPU time per request still shows in the Worker's metrics.
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: false },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      // The worker answers for the files in public/, so they carry the safety headers and lead to the real address. Cloudflare looks
      // for anything else among the files first, which is all a script needs, and asks the worker when there is none. Leave no path
      // out with "!": Cloudflare then answers for a missing script too, and the phone keeps that answer for a year. That happened on
      // 25 December 2026 to phones that opened the site while a deploy was spreading.
      runWorkerFirst: [
        "/favicon.ico",
        "/apple-touch-icon.png",
        "/icon.svg",
        "/icon-192.png",
        "/icon-512.png",
        "/icon-maskable-512.png",
        "/og.png",
        "/manifest.webmanifest",
        "/sw.js",
        "/fonts/*",
        "/vinext-client-entry-manifest.json",
        // The HEIC decoder runs under the policy its script is sent with, which only the worker adds (lib/content-policy.ts).
        `/${WORKERS_FOLDER}/*`,
      ],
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
      PHOTO_LINK_SECRET: bindings.secret(),
      // "on" shows Apple's sign-in button. Not a secret, but set like one, so it can be changed in Cloudflare without a deploy.
      APPLE_SIGN_IN: bindings.secret(),
      // The secret Supabase has too, made from Apple's key for six months at a time (docs/runbooks/security-settings.md). It switches a
      // member's Apple sign-in off before their account is deleted.
      APPLE_CLIENT_SECRET: bindings.secret(),
      // "on" lets the daily job erase files that belong to no photograph; anything else only counts them (lib/stray-files.ts).
      ERASE_STRAY_FILES: bindings.secret(),
      SERVER_TIMING: bindings.secret(),
      SENTRY_DSN: bindings.secret(),
      // How many error reports are passed on in a minute, from one address and in all. Sentry's free plan takes 5,000 a month.
      DIAGNOSTICS_PER_ADDRESS: bindings.rateLimit({ namespace: "1601", simple: { limit: 5, period: 60 } }),
      DIAGNOSTICS_IN_ALL: bindings.rateLimit({ namespace: "1602", simple: { limit: 10, period: 60 } }),
      // What is unusual within a minute (lib/photo-pace.ts, lib/diagnostics-server.ts), and each kind of alert once in that minute.
      PHOTOGRAPHS_OPENED: bindings.rateLimit({ namespace: "1603", simple: { limit: OPENED_ALERT, period: 60 } }),
      REQUESTS_REFUSED: bindings.rateLimit({ namespace: "1604", simple: { limit: REFUSALS_ALERT, period: 60 } }),
      ALERTS: bindings.rateLimit({ namespace: "1605", simple: { limit: 1, period: 60 } }),
    },
  }),
});
