import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    // Each database test starts its own in-memory Postgres, which is slow when many test files start together.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
