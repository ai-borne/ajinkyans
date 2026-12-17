import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

describe("automatic checks", () => {
  const workflow = readFileSync(join(import.meta.dirname, "../../../.github/workflows/ci.yml"), "utf8");

  it("audits dependencies for known security problems on every pull request, after installing from the lockfile", () => {
    assert.match(workflow, /pnpm audit --audit-level=moderate/);
    assert.ok(workflow.indexOf("pnpm install --frozen-lockfile") < workflow.indexOf("pnpm audit"));
    assert.match(workflow, /pull_request:/);
  });

  it("still lints, type-checks, tests, and builds", () => {
    for (const command of ["pnpm lint", "pnpm typecheck", "pnpm test", "pnpm --filter web build"]) {
      assert.ok(workflow.includes(command), command);
    }
  });
});
