import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E_ADDRESSES, secretNames } from "../lib/e2e-env.ts";
import { startFakeBackend } from "./fake-backend.ts";

// The command playwright.config.ts runs. If anything real is in reach it throws, and the browser tests do not start.
const example = readFileSync(join(import.meta.dirname, "../.dev.vars.example"), "utf8");
await startFakeBackend({ address: E2E_ADDRESSES.backend, env: process.env, names: secretNames(example) });
