import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// Serves the production build for the browser tests (playwright.config.ts starts it with `vite preview`). It differs
// from vite.config.ts in two ways that keep a test away from anything real: it reads no env file at all (envDir:
// false, so a developer's local secrets are never loaded), and it never connects to a remote Cloudflare service, so
// it needs no sign-in. The only values the server gets are the ones lib/e2e-env.ts passes in the process environment.
export default defineConfig({
  envDir: false,
  plugins: [cloudflare({ remoteBindings: false })],
});
