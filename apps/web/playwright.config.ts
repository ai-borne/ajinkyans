import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { e2eServerEnv, secretNames } from "./lib/e2e-env.ts";

// Browser tests for the signed-out pages. They run against the production build (pnpm --filter web build first), served
// by vite.e2e.config.ts with Turnstile's test keys and every secret empty: no real sign-in, no database, no secret in CI.
const PORT = 4173;
const baseURL = `http://localhost:${PORT}`;
const example = readFileSync(join(import.meta.dirname, ".dev.vars.example"), "utf8");

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL, serviceWorkers: "block", trace: "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec vite preview --config vite.e2e.config.ts --port ${PORT} --strictPort`,
    url: baseURL,
    // Never adopt a server that is already running: it could be a dev server holding real secrets.
    reuseExistingServer: false,
    timeout: 120_000,
    env: e2eServerEnv(process.env, secretNames(example)),
  },
});
