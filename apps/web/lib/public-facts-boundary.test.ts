import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles, filesUnder, isTestFile } from "./source-files.ts";

// Cloudflare's cache is shared by everyone who visits, so only what everyone may see goes in it: how many members and
// batches there are, and whether vouching is on. This fails if anything about a photograph or a member could reach it.
const root = join(import.meta.dirname, "..");
const core = join(root, "../../packages/core/src");
const code = (path: string) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
const shipped = [
  ...appSourceFiles(root),
  ...["worker.ts", "middleware.ts"].map((name) => join(root, name)),
  ...filesUnder(core, (name) => name.endsWith(".ts") && !isTestFile(name)),
];
const holding = (pattern: RegExp) => shipped.filter((path) => pattern.test(code(path))).map((path) => relative(root, path)).sort();

const CACHE = "lib/public-fact-cache.ts";
// The browser's own storage on one member's device, which gives nothing to work with on the server.
const DEVICE = ["lib/device-photo-stores.ts", "lib/device-photos.ts"];
const READER = "lib/public-facts-server.ts";
const HOME = "app/(public)/page.tsx";

describe("what may enter the cache every visitor shares", () => {
  it("is put there and read from there in one file", () => {
    assert.deepEqual(holding(/\bcaches\b/), [...DEVICE, CACHE]);
    assert.match(code(join(root, DEVICE[0]!)), /if \(typeof window === "undefined"[^;]*return null;/);
    // The other ways to ask Cloudflare, or the framework, to share an answer between visitors.
    assert.deepEqual(holding(/\bcacheEverything\b|\bcacheTtl\b|\bunstable_cache\b|["']use cache/), []);
  });

  it("is used by the public facts' reader alone, and the reader by the home page alone", () => {
    assert.deepEqual(holding(/["'(][^"']*\/public-fact-cache["']/), [READER]);
    assert.deepEqual(holding(/["'(][^"']*\/public-facts-server["']/), [HOME]);
  });

  it("is the two public facts and no third", () => {
    assert.match(code(join(root, CACHE)), /type PublicFact = "public-counts" \| "vouching-enabled";/);
    const asked = [...code(join(root, READER)).matchAll(/\.rpc\("([^"]+)"\)|\b(fetch[A-Z]\w+)\(/g)].map((match) => match[1] ?? match[2]);
    assert.deepEqual(asked.sort(), ["fetchPublicCounts", "vouching_enabled"]);
  });

  it("is asked for with the public key and no visitor's session, so the answer is the same for everyone", () => {
    const reader = code(join(root, READER));
    assert.match(reader, /SUPABASE_ANON_KEY/);
    for (const path of [CACHE, READER]) {
      assert.doesNotMatch(code(join(root, path)), /SERVICE_ROLE|createServiceClient|createSupabaseServer|cookies|headers\(|request|viewer|profile|photo|member/i, path);
    }
  });

  it("the scan sees a use when there is one", () => {
    assert.ok(/\bcaches\b/.test("const store = await caches.open(name);"));
    assert.ok(shipped.length > 100);
  });
});
