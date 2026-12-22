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

  it("binds the private photos bucket, and lets local development read and write the real one, as it always has", () => {
    assert.deepEqual(env.PHOTOS_BUCKET, { type: "r2", name: "ajinkyans-photos", dev: { remote: true } });
  });

  it("keeps every other binding local during development", () => {
    const others = Object.entries(env).filter(([name]) => name !== "AI" && name !== "PHOTOS_BUCKET");
    assert.ok(others.length > 0);
    for (const [name, binding] of others) {
      assert.notEqual(binding.dev?.remote, true, name);
    }
  });

  it("gives the worker no R2 key: the binding needs none, so there is none to leak", () => {
    assert.deepEqual(Object.keys(env).filter((name) => name.startsWith("R2_")), []);
  });
});
