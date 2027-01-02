import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const repo = join(import.meta.dirname, "../../..");
const manifest = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as { pnpm: { overrides: Record<string, string> } };
const lock = readFileSync(join(repo, "pnpm-lock.yaml"), "utf8");
const overrides = manifest.pnpm.overrides;

// Every override must still be doing something. Each one below was checked by taking it out, rebuilding the lockfile and
// running pnpm audit: without it the named package comes back in its vulnerable version, unless its line says otherwise.
// When a dependency no longer asks for the old version, take the override out and delete its line here; a new override
// needs a line here saying what asks for the old one.
const STILL_NEEDED: Record<string, string> = {
  typescript: "one compiler version for every package",
  "ws@<8.23.4": "@cloudflare/vite-plugin and its miniflare pin ws 8.23.1 (memory exhaustion and blocked event loop advisories)",
  "minimatch@<11.0.25": "a floor only: eslint asks for ^11.0.5, which still allows the versions with advisories, but a rebuilt lockfile is clean without it",
  "fflate@<0.7.5": "satori (used by @vercel/og, reached through vinext) pins fflate 0.7.3 (infinite loop advisory)",
};

// The first version of each package without its advisory. Nothing in the lockfile may be older.
const PATCHED: Record<string, string> = { ws: "8.23.4", minimatch: "11.0.25", fflate: "0.7.5", zod: "4.6.6" };

const parts = (version: string) => version.split(".").map(Number) as [number, number, number];
function isOlder(version: string, than: string): boolean {
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

// The versions of a package the lockfile resolves, read from its "packages:" entries ("  ws@8.23.1:").
function locked(name: string): string[] {
  const found = [...lock.matchAll(new RegExp(`^  ${name}@(\\d+\\.\\d+\\.\\d+):`, "gm"))].map((match) => match[1] as string);
  return [...new Set(found)];
}

describe("pnpm overrides", () => {
  it("are exactly the ones that are still needed", () => {
    assert.deepEqual(Object.keys(overrides).sort(), Object.keys(STILL_NEEDED).sort());
  });

  it("are the same in the lockfile as in package.json, so a frozen install accepts them", () => {
    const block = /^overrides:\n((?: {2}.+\n)+)/m.exec(lock)?.[1] ?? "";
    const inLock = Object.fromEntries(
      block
        .trimEnd()
        .split("\n")
        .map((line) => /^ {2}(.+?): (.+)$/.exec(line) as RegExpExecArray)
        .map((match) => [match[1], match[2]]),
    );
    assert.deepEqual(inLock, overrides);
  });

  it("never name a dist-tag or an open range as the version they force", () => {
    for (const [name, version] of Object.entries(overrides)) assert.match(version, /^\d+\.\d+\.\d+$/, name);
  });
});

describe("the lockfile", () => {
  for (const [name, patched] of Object.entries(PATCHED)) {
    it(`holds no ${name} older than ${patched}, the first version without its advisory`, () => {
      const versions = locked(name);
      assert.ok(versions.length > 0, `${name} is not in the lockfile`);
      assert.deepEqual(versions.filter((version) => isOlder(version, patched)), []);
    });
  }
});
