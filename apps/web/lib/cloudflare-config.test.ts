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

  it("is declared once in the worker config, the way the other plain settings are", () => {
    assert.ok(env.CAPTAIN_REVIEW, "CAPTAIN_REVIEW is not declared");
    assert.equal(env.CAPTAIN_REVIEW?.type, env.SITE_URL?.type);
  });

  it("is listed in the example settings file with no value, so a new setup has it off", () => {
    const example = readFileSync(join(root, ".dev.vars.example"), "utf8").split("\n");
    assert.ok(example.includes("CAPTAIN_REVIEW="), "CAPTAIN_REVIEW= is missing from .dev.vars.example");
  });

  it("is typed as optional text, so code must cope with it being unset", () => {
    const types = readFileSync(join(root, "cloudflare-workers.d.ts"), "utf8");
    assert.match(types, /CAPTAIN_REVIEW\?: string;/);
  });

  it("is read in one place, and its name is written nowhere else", () => {
    const named = ["app", "components", "lib", "view-models", "content"]
      .flatMap((folder) => walk(join(root, folder)))
      .filter((path) => readFileSync(path, "utf8").includes("CAPTAIN_REVIEW"))
      .map((path) => path.slice(root.length + 1))
      .filter((path) => !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"));
    assert.deepEqual(named, ["lib/env.ts"]);
    assert.match(readFileSync(join(root, "lib/env.ts"), "utf8"), /captainReviewEnabled\(env\.CAPTAIN_REVIEW\)/);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [join(dir, entry.name)] : [],
  );
}
