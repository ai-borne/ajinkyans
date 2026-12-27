import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// The commit, from scripts/deploy-vault.ts (lib/app-release.ts). Nothing here ever runs against the real buckets from a computer.
export default defineConfig({
  define: { __APP_RELEASE__: JSON.stringify(process.env.APP_RELEASE ?? "") },
  plugins: [cloudflare({ remoteBindings: false })],
});
