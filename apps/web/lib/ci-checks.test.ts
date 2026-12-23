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

  it("checks the speed budget right after the build, before the tests", () => {
    const build = workflow.indexOf("pnpm --filter web build");
    const budget = workflow.indexOf("pnpm --filter web test:budget");
    assert.ok(budget > build, "the budget step must come after the build");
    assert.ok(budget < workflow.indexOf("pnpm test"), "the budget step must come before the tests");
    assert.equal(workflow.split("pnpm --filter web test:budget").length - 1, 1, "the budget step runs once");
  });

  it("makes the budget step run every check that reads performance-budget.json", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { scripts: Record<string, string> };
    for (const file of ["performance-budget", "landing-bundle", "fonts", "image-encode"]) {
      assert.match(web.scripts["test:budget"] ?? "", new RegExp(`lib/${file}\\.test\\.ts`), file);
    }
  });

  it("runs the browser tests after the build, once Chromium and WebKit are installed, with no secrets", () => {
    const install = workflow.indexOf("playwright install");
    const browser = workflow.indexOf("pnpm --filter web test:e2e");
    assert.ok(install > workflow.indexOf("pnpm --filter web build"), "the browsers are installed after the build");
    assert.ok(browser > install, "the browser tests run after the browsers are installed");
    assert.match(workflow, /playwright install --with-deps chromium webkit$/m, "the member screens run in Safari's engine too");
    assert.doesNotMatch(workflow, /secrets\./, "the workflow must not read a repository secret");
    assert.doesNotMatch(workflow, /SUPABASE|R2_|RESEND|TURNSTILE/, "the workflow must not name a secret: the tests bring their own test keys");
  });

  it("pins every action to a full commit, with its version in a comment", () => {
    const uses = [...workflow.matchAll(/^\s*(?:- )?uses:\s*(.+)$/gm)].map((match) => match[1] ?? "");
    assert.ok(uses.length >= 3, "the workflow uses no actions, so this check would prove nothing");
    for (const line of uses) assert.match(line, /^[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, line);
  });

  it("keeps Playwright and Lighthouse out of production dependencies", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    for (const tool of ["@playwright/test", "playwright", "lighthouse"]) {
      assert.equal(web.dependencies[tool], undefined, `${tool} must not be a production dependency`);
      assert.ok(web.devDependencies[tool], `${tool} must be a dev dependency`);
    }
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
