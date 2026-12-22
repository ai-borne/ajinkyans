import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

// Development only. Vite does not look inside packages/core for packages to prepare, and one it meets while a page is
// rendering makes it reload the server mid-page, so the first page after a fresh install could fail.
const sharedPackages = { optimizeDeps: { include: ["@ajinkyans/core > exifr", "@ajinkyans/core > zod"] } };

export default defineConfig({
  environments: { rsc: sharedPackages, ssr: sharedPackages },
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
