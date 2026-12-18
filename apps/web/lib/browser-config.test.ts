import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { browserConfig } from "./browser-config.ts";

describe("browserConfig", () => {
  it("hands the browser the project address and the public key, and nothing else", () => {
    const config = browserConfig({
      SUPABASE_URL: "https://project.supabase.test",
      SUPABASE_ANON_KEY: "public-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "never-sent-to-a-browser",
      TURNSTILE_SECRET: "never-sent-either",
    } as Parameters<typeof browserConfig>[0]);
    assert.deepEqual(config, { url: "https://project.supabase.test", anonKey: "public-anon-key" });
    assert.deepEqual(Object.keys(config ?? {}).sort(), ["anonKey", "url"]);
  });

  it("has nothing for the browser when either one is missing or empty, so sign-in says the keys are missing", () => {
    assert.equal(browserConfig({}), null);
    assert.equal(browserConfig({ SUPABASE_URL: "https://project.supabase.test" }), null);
    assert.equal(browserConfig({ SUPABASE_ANON_KEY: "public-anon-key" }), null);
    assert.equal(browserConfig({ SUPABASE_URL: "", SUPABASE_ANON_KEY: "public-anon-key" }), null);
    assert.equal(browserConfig({ SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "" }), null);
  });
});
