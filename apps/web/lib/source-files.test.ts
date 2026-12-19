import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, before, describe, it } from "node:test";
import { appSourceFiles, filesUnder, isTestFile } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
let scratch = "";

const touch = (path: string) => {
  mkdirSync(join(scratch, path, ".."), { recursive: true });
  writeFileSync(join(scratch, path), "");
};
const names = (paths: string[]) => paths.map((path) => relative(scratch, path)).sort();

before(() => {
  scratch = mkdtempSync(join(tmpdir(), "source-files-"));
  for (const path of ["a.ts", "b.tsx", "c.css", "deep/d.ts", "deep/er/e.tsx", "deep/x.test.ts", "node_modules/f.ts", "dist/g.ts", ".vinext/h.ts"]) touch(path);
});

after(() => rmSync(scratch, { recursive: true, force: true }));

describe("filesUnder", () => {
  it("lists every file at any depth when no filter is given, and none from build or dependency folders", () => {
    assert.deepEqual(names(filesUnder(scratch)), ["a.ts", "b.tsx", "c.css", "deep/d.ts", "deep/er/e.tsx", "deep/x.test.ts"]);
  });

  it("keeps only the files whose name passes the filter", () => {
    assert.deepEqual(names(filesUnder(scratch, (name) => name.endsWith(".tsx"))), ["b.tsx", "deep/er/e.tsx"]);
  });

  it("gives the same order on every run, so a failing test names the same file every time", () => {
    assert.deepEqual(filesUnder(scratch), [...filesUnder(scratch)].sort());
  });
});

describe("isTestFile", () => {
  it("is true for .test.ts and .test.tsx only", () => {
    assert.equal(isTestFile("x.test.ts"), true);
    assert.equal(isTestFile("x.test.tsx"), true);
    assert.equal(isTestFile("x.ts"), false);
    assert.equal(isTestFile("contest.tsx"), false);
  });
});

describe("appSourceFiles", () => {
  it("is the web app's own code, with no test files", () => {
    const files = appSourceFiles(root);
    assert.ok(files.length > 50);
    assert.deepEqual(files.filter((path) => isTestFile(path)), []);
    assert.ok(files.some((path) => path.endsWith("lib/source-files.ts")));
  });
});

// Each test file once kept its own copy of this walk. One copy here means a change to what is skipped is made once.
describe("no private file walkers", () => {
  // private-paths.test.ts lists the folders directly under app/ once, which is not a walk.
  const exempt = new Set(["lib/source-files.ts", "lib/source-files.test.ts", "lib/private-paths.test.ts"]);

  it("is the only place in the app's tests and library that recurses through folders", () => {
    const offenders = filesUnder(root, (name) => name.endsWith(".ts") || name.endsWith(".tsx"))
      .map((path) => relative(root, path))
      .filter((path) => !exempt.has(path) && !path.startsWith("e2e/") && !path.startsWith("scripts/"))
      .filter((path) => readFileSync(join(root, path), "utf8").includes(".isDirectory()"));
    assert.deepEqual(offenders, []);
  });
});
