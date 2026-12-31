import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { WORKERS_FOLDER } from "./built-files.ts";
import { type Build, chunksLoaded, chunkText, containing, lazyChunks, openBuild, totalBytes } from "./build-chunks.ts";
import { loadBudget } from "./performance-budget.ts";
import { filesUnder, isTestFile } from "./source-files.ts";

// Integration test, on the real build. It measures the scripts the signed-out landing page loads from the files the
// build wrote (the chunk graph), because starting the built app needs Cloudflare sign-in and every secret.
// If there is no build, or the source is newer than it, this builds first (about a minute); CI builds before testing.

const root = join(import.meta.dirname, "..");
const output = join(root, ".cloudflare/output/v1/workers/default/assets");

// Bytes of script the landing page may load, uncompressed, from performance-budget.json (the one place the limits
// live). It was 1,018,809 with the member code in it, and is 552,329 now: a change that adds about 1% fails here.
const budget = loadBudget();

// Whole-library fingerprints, found in the build rather than assumed: the Supabase browser client, the query cache and
// the toasts. Each is needed by members and by nobody who has only opened the landing page.
const MEMBER_LIBRARIES = {
  "the Supabase browser client": "GoTrueClient",
  "the TanStack Query cache": "QueryClient",
  "the toasts": "data-sonner",
} as const;

const newestSource = (dir: string) =>
  Math.max(0, ...filesUnder(dir, (name) => !isTestFile(name) && !name.endsWith(".tsbuildinfo")).map((path) => statSync(path).mtimeMs));

function ensureBuild() {
  const marker = join(output, ".vite/manifest.json");
  if (existsSync(marker) && statSync(marker).mtimeMs > newestSource(root)) return;
  execFileSync("pnpm", ["exec", "vite", "build"], { cwd: root, stdio: "pipe", timeout: 10 * 60_000 });
}

let build: Build;
let landing: Set<string>;
let loginChunk: string;
let providersChunk: string;

before(() => {
  ensureBuild();
  build = openBuild(output);
  loginChunk = build.chunkOf("components/login-form.tsx");
  providersChunk = build.chunkOf("components/providers.tsx");
  const serviceWorker = containing(build, "/sw.js");
  assert.ok(serviceWorker.length > 0, "the service worker registration is not in the build");
  // What the landing page loads: every page's start-up chunks, the sign-in form, and the service worker registration.
  landing = chunksLoaded(build, [...build.startup, loginChunk, ...serviceWorker]);
});

describe("the HEIC decoder, in the build", () => {
  const decoder = () => readdirSync(join(output, WORKERS_FOLDER));

  it("is two files of its own, the script of its worker and the decoder", () => {
    assert.deepEqual(decoder().map((name) => name.split(".").pop()).sort(), ["js", "wasm"]);
  });

  it("is in no page's own scripts, and only one small script knows where it is", () => {
    const naming = decoder().map((name) => containing(build, name));
    assert.deepEqual(naming[0], naming[1]);
    assert.equal(naming[0]!.length, 1);
    const [knows] = naming[0]!;
    assert.ok(chunkText(build, knows!).length < 10_000);
    // Nothing imports that script at start-up, on any page.
    for (const entry of build.entries.values()) {
      for (const key of entry.imports ?? []) assert.notEqual(build.entries.get(key)?.file, knows, entry.file);
    }
    assert.ok(!build.startup.has(knows!) && !landing.has(knows!));
    assert.ok([...build.entries.values()].some((entry) => entry.dynamicImports?.some((key) => build.entries.get(key)?.file === knows)));
  });

  it("says whose it is and under which licence, as the licence asks (docs/third-party.md)", () => {
    const script = decoder().find((name) => name.endsWith(".js"))!;
    assert.match(chunkText(build, `${WORKERS_FOLDER}/${script}`), /libheif-js.{0,80}LGPL-3\.0/);
  });

  it("is no bigger than it was when it was taken in", () => {
    const bytes = decoder().reduce((sum, name) => sum + statSync(join(output, WORKERS_FOLDER, name)).size, 0);
    assert.ok(bytes < 1_650_000 && bytes > 1_400_000, `${bytes}`);
  });
});

describe("signed-out landing page, in the build", () => {
  for (const [name, marker] of Object.entries(MEMBER_LIBRARIES)) {
    it(`does not load ${name} when it opens`, () => {
      const holders = containing(build, marker);
      assert.ok(holders.length > 0, `${name} (${marker}) is not found in the build, so this check would prove nothing`);
      const loaded = holders.filter((chunk) => landing.has(chunk));
      assert.deepEqual(loaded, [], `${name} is loaded by the landing page through ${loaded.join(", ")}`);
    });

    it(`still loads ${name} for members, through the providers`, () => {
      const members = chunksLoaded(build, [providersChunk, ...build.startup]);
      assert.ok(containing(build, marker).some((chunk) => members.has(chunk)), `${name} is no longer loaded by the member pages`);
    });
  }

  it("fetches the Supabase browser client only when someone presses the sign-in button", () => {
    const lazy = lazyChunks(build, loginChunk);
    assert.ok(containing(build, MEMBER_LIBRARIES["the Supabase browser client"]).some((chunk) => lazy.has(chunk)));
  });

  it("does not load what finishes a sign-out: the server puts that into the page only for somebody who has one to finish", () => {
    assert.ok(!landing.has(build.chunkOf("components/unfinished-sign-out.tsx")));
  });

  it("stays under the script size limit", () => {
    const bytes = totalBytes(build, landing);
    assert.ok(bytes <= budget.landingScriptBytes, `the landing page loads ${bytes} bytes of script, over the ${budget.landingScriptBytes} limit`);
    assert.ok(bytes > 100_000, `${bytes} bytes is too small to be the real landing page: the measurement is wrong`);
  });
});
