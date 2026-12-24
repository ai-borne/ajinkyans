import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cloudflare, type PluginConfig } from "@cloudflare/vite-plugin";
import type { Plugin, UserConfig } from "vite";
import vinext from "vinext";

// The app's Vite settings, kept once for vite.config.ts (the real one) and vite.e2e-dev.config.ts (the browser tests').

// Development only. Vite does not look inside packages/core for packages to prepare, and one it meets while a page is
// rendering makes it reload the server mid-page, so the first page after a fresh install could fail.
const sharedPackages = { optimizeDeps: { include: ["@ajinkyans/core > exifr", "@ajinkyans/core > zod"] } };

// Development only. The Cloudflare plugin refuses to serve cloudflare.config.ts and every file it imports, in case one holds
// a secret. worker.ts needs one of them too, so the server would not start. That file holds only the site's public addresses,
// so it alone is handed over here; the refusal stays for everything else.
const SITE_ADDRESSES = join(import.meta.dirname, "lib/site-origin.ts");
const siteAddresses: Plugin = {
  name: "site-addresses",
  apply: "serve",
  load: (id) => (id === SITE_ADDRESSES ? readFileSync(SITE_ADDRESSES, "utf8") : null),
};

export function siteConfig(server: Pick<PluginConfig, "remoteBindings" | "persistState" | "inspectorPort">): UserConfig {
  return {
    environments: { rsc: sharedPackages, ssr: sharedPackages },
    resolve: {
      dedupe: ["react", "react-dom"],
    },
    plugins: [
      siteAddresses,
      vinext(),
      cloudflare({
        ...server,
        viteEnvironment: {
          name: "rsc",
          childEnvironments: ["ssr"],
        },
      }),
    ],
  };
}
