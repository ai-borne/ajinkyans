import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { chunksLoaded, chunkText, containing, lazyChunks, openBuild, totalBytes } from "./build-chunks.ts";

// A tiny made-up build in the shape vinext writes: a chunk graph, the source-to-chunk map and the entry manifest.
const dir = mkdtempSync(join(tmpdir(), "build-chunks-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const put = (path: string, content: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
};
const chunk = (name: string) => `_next/static/chunks/${name}.js`;
put(chunk("entry"), "entry code");
put(chunk("runtime"), "runtime code");
put(chunk("form"), "form code");
put(chunk("shared"), "shared code!");
put(chunk("heavy"), "HeavyLibrary code that is large");
put(chunk("providers"), "providers code");
put(".vite/manifest.json", JSON.stringify({
  "_entry.js": { file: chunk("entry"), imports: ["_runtime.js"] },
  "_runtime.js": { file: chunk("runtime") },
  "_form.js": { file: chunk("form"), imports: ["_shared.js"], dynamicImports: ["_heavy.js"] },
  "_shared.js": { file: chunk("shared") },
  "_heavy.js": { file: chunk("heavy") },
  "_providers.js": { file: chunk("providers"), imports: ["_heavy.js"] },
}));
put(".vite/vinext-client-reference-sources.json", JSON.stringify({
  "components/login-form.tsx": chunk("form"),
  "components/providers.tsx": chunk("providers"),
  "../../node_modules/vinext/dist/shims/layout-segment-context.js": chunk("shared"),
}));
put("vinext-client-entry-manifest.json", JSON.stringify({ appBrowserEntry: chunk("entry"), appBrowserRuntime: chunk("entry"), appRouteManifest: chunk("runtime") }));

const build = openBuild(dir);

describe("openBuild", () => {
  it("knows where each client component's chunk is, and which chunks every page starts with", () => {
    assert.equal(build.chunkOf("components/login-form.tsx"), chunk("form"));
    assert.throws(() => build.chunkOf("components/missing.tsx"), /missing\.tsx/);
    assert.deepEqual([...build.startup].sort(), [chunk("entry"), chunk("runtime"), chunk("shared")].sort());
  });
});

describe("chunksLoaded", () => {
  it("follows what a chunk loads at start-up, through the chunks it imports", () => {
    assert.deepEqual([...chunksLoaded(build, [chunk("form")])].sort(), [chunk("form"), chunk("shared")]);
    assert.deepEqual([...chunksLoaded(build, [chunk("entry")])].sort(), [chunk("entry"), chunk("runtime")]);
  });

  it("includes a chunk another chunk imports statically, so a heavy library cannot hide behind a wrapper", () => {
    assert.ok(chunksLoaded(build, [chunk("providers")]).has(chunk("heavy")));
  });

  it("leaves out what a chunk only loads on demand, and lists it as lazy", () => {
    assert.equal(chunksLoaded(build, [chunk("form")]).has(chunk("heavy")), false);
    assert.deepEqual([...lazyChunks(build, chunk("form"))], [chunk("heavy")]);
  });
});

describe("reading chunks", () => {
  it("finds the chunks that hold a marker, and adds up the bytes of a set", () => {
    assert.deepEqual(containing(build, "HeavyLibrary"), [chunk("heavy")]);
    assert.equal(chunkText(build, chunk("entry")), "entry code");
    assert.equal(totalBytes(build, [chunk("entry"), chunk("runtime")]), "entry code".length + "runtime code".length);
  });
});
