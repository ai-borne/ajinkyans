import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { pictureCounter } from "./e2e/picture-counter.ts";
import { e2eStorage } from "./lib/e2e-env.ts";
import { ALIAS_HOSTS } from "./lib/site-origin.ts";

// Serves the production build for the browser tests (playwright.config.ts starts it with `vite preview`). It differs
// from vite.config.ts in two ways that keep a test away from anything real: it reads no env file at all (envDir:
// false, so a developer's local secrets are never loaded), and it never connects to a remote Cloudflare service, so
// it needs no sign-in. The only values the server gets are the ones lib/e2e-env.ts passes in the process environment.
// Its storage is its own part's, and it opens no debugging port, so runs side by side cannot meet.
export default defineConfig({
  envDir: false,
  // The site's other names, so a test can ask for one and see the worker send it on.
  preview: { allowedHosts: [...ALIAS_HOSTS] },
  plugins: [pictureCounter(), cloudflare({ remoteBindings: false, persistState: { path: e2eStorage(process.env) }, inspectorPort: false })],
});
