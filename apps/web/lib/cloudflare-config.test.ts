import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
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

describe("the captain review setting", () => {
  const root = join(import.meta.dirname, "..");

  it("is not a worker setting: it lives in the database, so the app and the database guard read one value", () => {
    assert.equal(env.CAPTAIN_REVIEW, undefined);
    assert.doesNotMatch(readFileSync(join(root, "cloudflare-workers.d.ts"), "utf8"), /CAPTAIN_REVIEW/);
    assert.doesNotMatch(readFileSync(join(root, ".dev.vars.example"), "utf8"), /CAPTAIN_REVIEW/);
  });

  it("has no copy in the app's code, whatever it is called", () => {
    const named = ["app", "components", "lib", "view-models", "content"]
      .flatMap((folder) => walk(join(root, folder)))
      .filter((path) => !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"))
      .filter((path) => readFileSync(path, "utf8").includes("CAPTAIN_REVIEW"))
      .map((path) => path.slice(root.length + 1));
    assert.deepEqual(named, []);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [join(dir, entry.name)] : [],
  );
}
