import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Screen tests and hook tests (view-models/*.test.tsx). They render React in jsdom. Every other test
// (content, lib, view-models) stays on node:test, so the two runners never
// pick up each other's files: Vitest owns *.test.tsx, node:test owns *.test.ts.
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) },
      { find: /^next\/link$/, replacement: "vinext/shims/link" },
      { find: /^next\/navigation$/, replacement: "vinext/shims/navigation" },
      { find: /^next\/server$/, replacement: "vinext/shims/server" },
      { find: /^next\/server$/, replacement: "vinext/shims/server" },
    ],
  },
  test: {
    environment: "jsdom",
    include: ["{app,components,screen-test,view-models}/**/*.test.tsx"],
    setupFiles: ["./screen-test/setup.ts"],
    restoreMocks: true,
  },
});
