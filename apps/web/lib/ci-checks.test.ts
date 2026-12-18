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

  it("builds the web app before it runs the tests, because the landing bundle test measures the build", () => {
    assert.ok(workflow.indexOf("pnpm --filter web build") < workflow.indexOf("pnpm test"));
    const bundleTest = readFileSync(join(import.meta.dirname, "landing-bundle.test.ts"), "utf8");
    assert.match(bundleTest, /\.cloudflare\/output/);
  });

  it("runs the screen tests as part of pnpm test", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    assert.match(web.scripts.test ?? "", /test:unit/);
    assert.match(web.scripts.test ?? "", /test:screens/);
    assert.match(web.scripts["test:screens"] ?? "", /^vitest run\b/);
  });

  it("keeps the screen-test tools out of production dependencies", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const tools = ["vitest", "jsdom", "vitest-axe", "@testing-library/react", "@testing-library/dom", "@testing-library/user-event", "@testing-library/jest-dom"];
    for (const tool of tools) {
      assert.equal(web.dependencies[tool], undefined, `${tool} must not be a production dependency`);
      assert.ok(web.devDependencies[tool], `${tool} must be a dev dependency`);
    }
  });
});
