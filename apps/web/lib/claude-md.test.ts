import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const claude = readFileSync(join(root, "../../CLAUDE.md"), "utf8");
const config = readFileSync(join(root, "vitest.config.ts"), "utf8");

// CLAUDE.md says where each kind of test lives. It has to stay true to what Vitest really runs.
describe("CLAUDE.md on how tests are laid out", () => {
  const folders = /include: \["\{([^}]+)\}\//.exec(config)?.[1]?.split(",") ?? [];

  it("names every folder Vitest picks .test.tsx files up from", () => {
    assert.ok(folders.length >= 3, "could not read the folders from vitest.config.ts");
    for (const folder of folders) assert.ok(claude.includes(`\`${folder}\``), `${folder} is not named`);
  });

  it("describes hook tests, because view-models holds .test.tsx files that render hooks", () => {
    const hookTests = filesUnder(join(root, "view-models"), (name) => name.endsWith(".test.tsx"));
    assert.ok(hookTests.length > 0, "expected hook tests in view-models");
    assert.match(claude, /Hook tests live in `view-models`/);
    for (const path of hookTests) assert.match(readFileSync(path, "utf8"), /renderHook/, relative(root, path));
  });

  it("does not claim that .tsx tests are only screen tests", () => {
    assert.doesNotMatch(claude, /only screen tests|screen tests only|\.test\.tsx[^\n]*\bonly\b[^\n]*screen/i);
  });
});
