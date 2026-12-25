import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { appSourceFiles, filesUnder, isTestFile } from "./source-files.ts";

// Cloudflare's cache is shared by everyone who visits, so only what everyone may see goes in it: how many members and
// batches there are, and whether vouching is on. This fails if anything about a photograph or a member could reach it.
// The one exception has a cache of its own: small copies of photographs, which only the members' image route can look in, and
// only for a member it has already allowed to see that very photograph (lib/edge-photos.ts, lib/photo-image-linked.test.ts).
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
const DEVICE = ["lib/device-photo-stores.ts", "lib/device-photos-web.ts"];
const EDGE = "lib/edge-photos.ts";
const READER = "lib/public-facts-server.ts";
const HOME = "app/(public)/page.tsx";

describe("what may enter the cache every visitor shares", () => {
  it("is put there and read from there in one file", () => {
    assert.deepEqual(holding(/\bcaches\b/), [...DEVICE, EDGE, CACHE]);
    assert.match(code(join(root, DEVICE[0]!)), /if \(typeof window === "undefined"[^;]*return null;/);
    // The other ways to ask Cloudflare, or the framework, to share an answer between visitors.
    assert.deepEqual(holding(/\bcacheEverything\b|\bcacheTtl\b|\bunstable_cache\b|["']use cache/), []);
  });

  it("is used by the public facts' reader alone, and the reader by the home page alone", () => {
    assert.deepEqual(holding(/["'(][^"']*\/public-fact-cache["']/), [READER]);
    assert.deepEqual(holding(/["'(][^"']*\/public-facts-server["']/), [HOME]);
  });

  it("keeps photographs apart, behind the one route that checks each member, never the family link's", () => {
    assert.deepEqual(holding(/\bmemberEdgePhotos\b/), ["app/api/v1/photos/[id]/image/[variant]/route.ts", EDGE]);
    const names = [EDGE, CACHE].map((path) => /const (?:CACHE_)?NAME = "([^"]+)"/.exec(code(join(root, path)))?.[1]);
    assert.ok(names.every(Boolean) && names[0] !== names[1], String(names));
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
