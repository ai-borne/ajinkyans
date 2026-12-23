import { defineConfig } from "vite";
import { siteConfig } from "./vite.site.ts";

// The development server for the browser tests (playwright.config.ts starts it with `vite dev`). It is the one
// `pnpm --filter web dev` starts, kept away from anything real in the same two ways as vite.e2e.config.ts: it reads no env
// file, and it never connects to a remote Cloudflare service.
export default defineConfig({ ...siteConfig({ remoteBindings: false }), envDir: false });
