import assert from "node:assert/strict";
import { describe, it } from "node:test";
import config from "../cloudflare.config.ts";

type Binding = { type: string; dev?: { remote?: boolean } };

const env = config.worker.env as Record<string, Binding>;

describe("cloudflare worker bindings", () => {
  it("keeps the photo check's AI binding, so the deployed worker still runs it", () => {
    assert.equal(env.AI?.type, "ai");
  });

  it("lets local development reach the real AI service, which cannot run on a laptop", () => {
    assert.equal(env.AI?.dev?.remote, true);
  });

  it("keeps every other binding local during development", () => {
    const others = Object.entries(env).filter(([name]) => name !== "AI");
    for (const [name, binding] of others) {
      assert.notEqual(binding.dev?.remote, true, name);
    }
  });
});
