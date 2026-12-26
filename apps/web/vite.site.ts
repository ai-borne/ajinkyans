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

// The names of the built scripts, stylesheets and other files are vinext's own with a mark in front. On 25 December 2026 a deploy left
// some phones holding "not found" for names without it, for a year (cloudflare.config.ts), so with it every file has a name no phone
// has met. Do not take it away before 2028.
const BUILT = "_next/static";
const MARK = "v2-";
const FILE_NAMES = {
  entryFileNames: `${BUILT}/chunks/${MARK}[hash].js`,
  chunkFileNames: `${BUILT}/chunks/${MARK}[hash].js`,
  assetFileNames: ({ names }: { names: string[] }) =>
    names.some((name) => name.endsWith(".css")) ? `${BUILT}/css/${MARK}[hash][extname]` : `${BUILT}/media/${MARK}[name].[hash][extname]`,
};

type Server = Pick<PluginConfig, "remoteBindings" | "persistState" | "inspectorPort">;

export function siteConfig(server: Server, env: Readonly<Record<string, string | undefined>> = process.env): UserConfig {
  return {
    // The commit, from scripts/deploy-production.ts (lib/app-release.ts).
    define: { __APP_RELEASE__: JSON.stringify(env.APP_RELEASE ?? "") },
    environments: {
      // "hidden": no script says there is a map. The deploy takes them out before anything is sent (lib/source-maps.ts).
      client: { build: { sourcemap: env.SOURCE_MAPS ? "hidden" : false, rolldownOptions: { output: FILE_NAMES } } },
      rsc: sharedPackages,
      ssr: sharedPackages,
    },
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
