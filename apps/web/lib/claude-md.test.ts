import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "./source-files.ts";

const root = join(import.meta.dirname, "..");
const claude = readFileSync(join(root, "../../CLAUDE.md"), "utf8");
// The test rules load only for work in apps/web, so they live in its own CLAUDE.md.
const webClaude = readFileSync(join(root, "CLAUDE.md"), "utf8");
const config = readFileSync(join(root, "vitest.config.ts"), "utf8");

// apps/web/CLAUDE.md says where each kind of test lives. It has to stay true to what Vitest really runs.
describe("apps/web/CLAUDE.md on how tests are laid out", () => {
  const folders = /include: \["\{([^}]+)\}\//.exec(config)?.[1]?.split(",") ?? [];

  it("names every folder Vitest picks .test.tsx files up from", () => {
    assert.ok(folders.length >= 3, "could not read the folders from vitest.config.ts");
    for (const folder of folders) assert.ok(webClaude.includes(`\`${folder}\``), `${folder} is not named`);
  });

  it("describes hook tests, because view-models holds .test.tsx files that render hooks", () => {
    const hookTests = filesUnder(join(root, "view-models"), (name) => name.endsWith(".test.tsx"));
    assert.ok(hookTests.length > 0, "expected hook tests in view-models");
    assert.match(webClaude, /Hook tests live in `view-models`/);
    for (const path of hookTests) assert.match(readFileSync(path, "utf8"), /renderHook/, relative(root, path));
  });

  it("does not claim that .tsx tests are only screen tests", () => {
    assert.doesNotMatch(webClaude, /only screen tests|screen tests only|\.test\.tsx[^\n]*\bonly\b[^\n]*screen/i);
  });
});

// Sunil's guideline (21 December 2026), in his own words, in CLAUDE.md and in the Cursor rules alike.
describe("CLAUDE.md on mobile portability and scale", () => {
  const words = "So any development, code logic etc is required to be done, keeping in mind portability to mobile apps & scalable nature for increased users, in mind.";
  const cursor = readFileSync(join(root, "../../.cursor/rules/portability.mdc"), "utf8");

  it("keeps Sunil's words in both places", () => {
    for (const text of [claude, cursor]) {
      assert.ok(text.includes("this web app will eventually get converted in android/ iOS app."));
      assert.ok(text.includes(words));
    }
  });

  it("says what it means here: logic in core, a fallback for browser-only APIs, touch, paging, and no work that grows with all users", () => {
    for (const text of [claude, cursor]) {
      for (const point of [/packages\/core/, /fallback/i, /touch/i, /paginat/i, /index/i, /grows with the total number of/i]) assert.match(text, point);
    }
  });
});

// Sunil agreed to this on 24 December 2026: CI runs everything on several machines, so a Mac need not repeat all of it.
describe("CLAUDE.md on the checks before a push", () => {
  const gate = claude.slice(claude.indexOf("# The gate"), claude.indexOf("# Permissions"));

  it("names every quick check, and runs the tests afresh, because Turbo can replay a pass after only supabase/ changed", () => {
    for (const command of ["pnpm lint", "pnpm typecheck", "pnpm --filter web build", "pnpm --filter web test:budget", "pnpm test --force", "pnpm audit --audit-level=moderate"]) {
      assert.ok(gate.includes(`\`${command}\``), command);
    }
  });

  it("still asks for every browser test: on the pull request always, and locally when their own setup changes", () => {
    assert.match(gate, /CI[^\n]*every browser test/);
    assert.match(gate, /playwright\.config\.ts[^\n]*all of them locally/);
    assert.match(gate, /never skip/i);
  });

  it("is the only copy: the Cursor rule points to it", () => {
    assert.match(readFileSync(join(root, "../../.cursor/rules/workflow.mdc"), "utf8"), /"The gate" in `CLAUDE\.md`/);
  });
});
