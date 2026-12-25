import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { MEMBER_SPECS, memberProjects } from "./e2e/member-projects.ts";
import { E2E_ADDRESSES, LOOPBACK, NO_WAY_OUT, e2eMemberEnv, e2eServerEnv, secretNames, withoutSecrets } from "./lib/e2e-env.ts";

// Browser tests. They run against the production build (pnpm --filter web build first), served twice by
// vite.e2e.config.ts with Turnstile's test keys and every real secret empty: once with no database, for the signed-out
// pages, and once on the fake backend (e2e/fake-backend.ts), for the member screens. The development server is started once
// too, so it cannot stop working unseen. No real sign-in, no secret in CI.
const names = secretNames(readFileSync(join(import.meta.dirname, ".dev.vars.example"), "utf8"));

const DEV_SPEC = /dev-server\.spec\.ts/;

const site = (address: string, env: Record<string, string>, command = "preview --config vite.e2e.config.ts") => ({
  command: `pnpm exec vite ${command} --host ${LOOPBACK} --port ${new URL(address).port} --strictPort`,
  url: address,
  // Never adopt a server that is already running: it could be a dev server holding real secrets.
  reuseExistingServer: false,
  timeout: 120_000,
  env,
});

// vinext refuses a second development server in one folder, to tell a person that theirs is already running. Nothing is shared:
// each part of a split run, and anyone's own server, has its own address, storage and prepared packages.
const devServerEnv = { ...e2eMemberEnv(process.env, names, E2E_ADDRESSES.backend), VINEXT_NO_DEV_LOCK: "1" };

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { serviceWorkers: "block", trace: "off", proxy: NO_WAY_OUT },
  projects: [
    { name: "chromium", testIgnore: [MEMBER_SPECS, DEV_SPEC], use: { ...devices["Desktop Chrome"], baseURL: E2E_ADDRESSES.signedOut } },
    { name: "dev-server", testMatch: DEV_SPEC, use: { ...devices["Desktop Chrome"], baseURL: E2E_ADDRESSES.devServer } },
    ...memberProjects(E2E_ADDRESSES.member),
  ],
  webServer: [
    site(E2E_ADDRESSES.signedOut, e2eServerEnv(process.env, names)),
    {
      command: "node --import ./test-register.mjs --experimental-strip-types e2e/start-fake-backend.ts",
      port: Number(new URL(E2E_ADDRESSES.backend).port),
      reuseExistingServer: false,
      env: withoutSecrets(process.env, names),
    },
    site(E2E_ADDRESSES.member, e2eMemberEnv(process.env, names, E2E_ADDRESSES.backend)),
    site(E2E_ADDRESSES.devServer, devServerEnv, "dev --config vite.e2e-dev.config.ts"),
  ],
});
