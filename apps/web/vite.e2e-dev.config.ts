import { defineConfig } from "vite";
import { E2E_FOLDERS } from "./lib/e2e-env.ts";
import { siteConfig } from "./vite.site.ts";

// The development server for the browser tests (playwright.config.ts starts it with `vite dev`). It is the one
// `pnpm --filter web dev` starts, kept away from anything real in the same two ways as vite.e2e.config.ts: it reads no env
// file, and it never connects to a remote Cloudflare service. What it writes is its own part's too.
export default defineConfig({
  ...siteConfig({ remoteBindings: false, persistState: { path: E2E_FOLDERS.storage }, inspectorPort: false }),
  envDir: false,
  cacheDir: E2E_FOLDERS.devCache,
});
