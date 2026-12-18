import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Screen tests only. They render React components in jsdom. Every other test
// (content, lib, view-models) stays on node:test, so the two runners never
// pick up each other's files: Vitest owns *.test.tsx, node:test owns *.test.ts.
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) },
      { find: /^next\/link$/, replacement: "vinext/shims/link" },
    ],
  },
  test: {
    environment: "jsdom",
    include: ["{app,components,screen-test}/**/*.test.tsx"],
    setupFiles: ["./screen-test/setup.ts"],
    restoreMocks: true,
  },
});
