import { describe, expect, it } from "vitest";
import config from "../vitest.config";

// Every database test starts its own in-memory Postgres (a WebAssembly build), which takes a few seconds when many
// test files start together. The default 5 seconds made search-order fail now and then while passing alone in under one.
describe("the core test settings", () => {
  it("allow a database test enough time to start under load", () => {
    expect(config.test?.testTimeout).toBeGreaterThanOrEqual(30_000);
    expect(config.test?.hookTimeout).toBeGreaterThanOrEqual(30_000);
  });
});
