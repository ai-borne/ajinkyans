import { bindings, defineConfig, defineWorker, triggers } from "cf/config";
import { VAULT_JOB } from "../lib/timed-jobs.ts";

// The program that copies the photographs to a second, locked bucket (lib/photo-vault.ts). It is not part of the site, so nothing the
// site holds can reach the copies, and it has no address, so nobody can call it. Deploy it with scripts/deploy-vault.ts.
export default defineConfig({
  worker: defineWorker({
    name: "ajinkyans-vault",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-12-06",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    previewUrls: false,
    triggers: [triggers.scheduled({ schedule: VAULT_JOB.schedule })],
    observability: { enabled: true, logs: { enabled: true, invocationLogs: true }, traces: { enabled: false } },
    env: {
      PHOTOS_BUCKET: bindings.r2({ name: "ajinkyans-photos" }),
      VAULT_BUCKET: bindings.r2({ name: "ajinkyans-photo-vault" }),
      // Only looked at: is there a new copy of the database every week (lib/backup-watch.ts)?
      BACKUPS_BUCKET: bindings.r2({ name: "ajinkyans-backups" }),
      SENTRY_DSN: bindings.secret(),
    },
  }),
});
