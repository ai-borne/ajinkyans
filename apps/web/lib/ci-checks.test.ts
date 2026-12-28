import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { LOOPBACK } from "./e2e-env.ts";

const repo = join(import.meta.dirname, "../../..");
const workflow = readFileSync(join(repo, ".github/workflows/ci.yml"), "utf8");
// The steps every job starts with: pnpm, Node.js and the packages from the lockfile.
const setup = readFileSync(join(repo, ".github/actions/setup/action.yml"), "utf8");

// The one name the branch rule on main waits for. Renaming the job would leave every pull request waiting for ever.
const REQUIRED_CHECK = "Lint, types, tests, and build";

// Each job's own text, by its key: the lines between one two-space key under "jobs:" and the next.
const jobs = Object.fromEntries(
  workflow
    .slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length)
    .split(/^(?= {2}[\w-]+:$)/m)
    .map((block) => [/^ {2}([\w-]+):$/m.exec(block)?.[1] ?? "", block]),
);
const jobRunning = (command: string) => {
  const found = Object.values(jobs).filter((block) => block.includes(`run: ${command}`));
  assert.equal(found.length, 1, `exactly one job should run ${command}`);
  return found[0] ?? "";
};
const machinesIn = (block: string) => (/shard: \[([\d, ]+)\]/.exec(block)?.[1] ?? "").split(",").map(Number);
const inOrder = (block: string, ...commands: string[]) => {
  const places = commands.map((command) => block.indexOf(command));
  assert.ok(places.every((place, index) => place >= 0 && place > (places[index - 1] ?? -1)), commands.join(", then "));
};

describe("automatic checks", () => {
  it("run on every pull request and on main, whatever files changed", () => {
    assert.match(workflow, /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n\n/m);
    assert.doesNotMatch(workflow, /paths(-ignore)?:|continue-on-error|pull_request_target/);
  });

  it("install every package from the lockfile, in every job that installs any", () => {
    assert.match(setup, /pnpm install --frozen-lockfile$/m);
    assert.doesNotMatch(workflow, /pnpm install/, "a job installs by the shared setup, not by itself");
    for (const [name, block] of Object.entries(jobs)) {
      if (block.includes("pnpm ")) inOrder(block, "uses: ./.github/actions/setup", "run: pnpm ");
      else assert.equal(name, "gate", "only the last job runs without the packages");
    }
  });

  it("audit dependencies for known security problems, lint and type-check", () => {
    for (const command of ["pnpm audit --audit-level=moderate", "pnpm lint", "pnpm typecheck"]) jobRunning(command);
  });

  it("run the tests of every package that has any, so a new package cannot be left out", () => {
    const tested = ["apps", "packages"]
      .flatMap((folder) => readdirSync(join(repo, folder)).map((name) => join(repo, folder, name, "package.json")))
      .filter((path) => existsSync(path))
      .map((path) => JSON.parse(readFileSync(path, "utf8")) as { name: string; scripts?: Record<string, string> })
      .filter((manifest) => manifest.scripts?.test);
    assert.ok(tested.length >= 2, "expected at least the web app and core");
    for (const { name } of tested) jobRunning(`pnpm --filter ${name} test\n`);
  });

  it("build the web app, then check the speed budget, then test, because those two measure the build", () => {
    inOrder(jobRunning("pnpm --filter web test:budget"), "run: pnpm --filter web build", "run: pnpm --filter web test:budget", "run: pnpm --filter web test\n");
    const bundleTest = readFileSync(join(import.meta.dirname, "landing-bundle.test.ts"), "utf8");
    assert.match(bundleTest, /\.cloudflare\/output/);
  });

  // Turbo's key leaves out files the tests read, such as supabase/ and .github/. Keeping the browsers saved 5 seconds.
  it("keep nothing from an earlier run but pnpm's packages, so an old pass can never stand in for a new one", () => {
    assert.doesNotMatch(workflow + setup, /actions\/cache|\.turbo|TURBO_/);
  });

  it("runs the screen tests as part of pnpm test", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    assert.match(web.scripts.test ?? "", /test:unit/);
    assert.match(web.scripts.test ?? "", /test:screens/);
    assert.match(web.scripts["test:screens"] ?? "", /^vitest run\b/);
  });

  it("makes the budget step run every check that reads performance-budget.json", () => {
    const web = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { scripts: Record<string, string> };
    for (const file of ["performance-budget", "landing-bundle", "fonts", "image-encode"]) {
      assert.match(web.scripts["test:budget"] ?? "", new RegExp(`lib/${file}\\.test\\.ts`), file);
    }
  });

  it("runs the browser tests on the build made beside them, with no secrets", () => {
    inOrder(jobs.browser ?? "", "run: pnpm --filter web build", "run: pnpm --filter web test:e2e");
    for (const text of [workflow, setup]) {
      assert.doesNotMatch(text, /secrets\.|github\.token|GITHUB_TOKEN/, "the workflow must not read a repository secret");
      assert.doesNotMatch(text, /SUPABASE|R2_|RESEND|TURNSTILE/, "the workflow must not name a secret: the tests bring their own test keys");
    }
  });

  // Ubuntu's package mirror is sometimes so slow that installing the browsers took over nine minutes on one machine.
  it("takes Chromium and WebKit from Playwright's own image, of the installed version and pinned to its exact content", () => {
    const image = /^ {6}image: mcr\.microsoft\.com\/playwright:v([\d.]+)-[a-z]+@sha256:[0-9a-f]{64}$/m.exec(jobs.browser ?? "");
    const installed = JSON.parse(readFileSync(join(import.meta.dirname, "../node_modules/@playwright/test/package.json"), "utf8")) as { version: string };
    assert.equal(image?.[1], installed.version, "after a Playwright update, change the image's version and digest in ci.yml too");
    assert.doesNotMatch(workflow, /playwright install|apt-get/);
  });

  // A machine may take "localhost" as ::1 for the server and as 127.0.0.1 for a test that calls it, which is then refused.
  it("starts the test servers on this computer's one named address, not on whichever localhost means there", () => {
    const config = readFileSync(join(import.meta.dirname, "../playwright.config.ts"), "utf8");
    assert.match(config, /vite \$\{command\} --host \$\{LOOPBACK\} --port/);
    assert.equal(LOOPBACK, "127.0.0.1", "never an address other computers can reach");
  });

  it("splits the browser tests by the number of machines there are, and lets each one finish", () => {
    const browser = jobs.browser ?? "";
    const machines = machinesIn(browser);
    assert.ok(machines.length > 1);
    assert.deepEqual(machines, machines.map((_, index) => index + 1), "counted from 1 with none left out");
    assert.match(browser, /run: pnpm --filter web test:e2e:share \$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}$/m, "the total is counted, never typed");
    assert.match(browser, /fail-fast: false/);
  });

  // GitHub's limit for the Free plan, over all of the account's repositories: https://docs.github.com/en/actions/reference/limits
  // One job more would wait until another ends, and the whole run would take twice as long.
  it("starts no more jobs at once than GitHub runs for this account", () => {
    const JOBS_AT_ONCE = 20;
    const sideBySide = Object.keys(jobs).filter((name) => name !== "browser" && name !== "gate").length + machinesIn(jobs.browser ?? "").length;
    assert.ok(sideBySide <= JOBS_AT_ONCE, `${sideBySide} jobs`);
  });

  it("never retries a browser test or runs two at once, because the tests share one fake backend", () => {
    const config = readFileSync(join(import.meta.dirname, "../playwright.config.ts"), "utf8");
    assert.match(config, /^ {2}retries: 0,$/m);
    assert.match(config, /^ {2}workers: 1,$/m);
    assert.match(config, /forbidOnly: Boolean\(process\.env\.CI\)/);
    assert.doesNotMatch(workflow, /--retries|--workers|--grep|--project|--pass-with-no-tests|--last-failed|--only-changed/);
  });

  it("ends in one job, under the name main's branch rule waits for, that waits for every other job", () => {
    const { gate = "", ...others } = jobs;
    assert.ok(gate.includes(`name: ${REQUIRED_CHECK}\n`));
    assert.equal(workflow.split(`name: ${REQUIRED_CHECK}\n`).length - 1, 1, "no other job has that name");
    const needs = (/needs: \[([^\]]+)\]/.exec(gate)?.[1] ?? "").split(",").map((name) => name.trim());
    assert.deepEqual(needs.sort(), Object.keys(others).sort());
    // GitHub counts a skipped check as passed, and a job is skipped when one it needs fails, unless it says always().
    assert.match(gate, /^ {4}if: always\(\)$/m);
    assert.match(gate, /NEEDS: \$\{\{ toJSON\(needs\) \}\}/);
    assert.match(gate, /jq -e 'all\(\.\[\]; \.result == "success"\)'/);
    for (const block of Object.values(others)) assert.doesNotMatch(block, /^ {4}(if|needs):/m, "no other job can be skipped");
  });

  it("checks in that last job that the split ran every browser test in the unsplit list", () => {
    assert.match(jobRunning("pnpm --filter web test:e2e --list --reporter=json"), /name: browser-tests-listed$/m);
    assert.match(jobs.browser ?? "", /name: browser-tests-\$\{\{ matrix\.shard \}\}$/m);
    inOrder(jobs.gate ?? "", "jq -e", "pattern: browser-tests-*", "scripts/check-browser-tests.ts");
  });

  it("gives the workflow read access to the code and nothing more, and leaves no sign-in behind for later steps", () => {
    assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m);
    assert.equal(workflow.split("permissions:").length - 1, 1, "no job widens it");
    const checkouts = workflow.split("uses: actions/checkout@").length - 1;
    assert.equal(checkouts, Object.keys(jobs).length);
    assert.equal(workflow.split("persist-credentials: false").length - 1, checkouts);
  });

  it("cancels an older run of the same branch, and stops a job that hangs", () => {
    assert.match(workflow, /cancel-in-progress: true/);
    for (const [name, block] of Object.entries(jobs)) assert.match(block, /^ {4}timeout-minutes: \d+$/m, name);
  });

  it("pins every action to a full commit, with its version in a comment", () => {
    const uses = [...(workflow + setup).matchAll(/^\s*(?:- )?uses:\s*(.+)$/gm)].map((match) => match[1] ?? "");
    const outside = uses.filter((line) => line !== "./.github/actions/setup");
    assert.ok(outside.length >= 3, "the workflow uses no actions, so this check would prove nothing");
    for (const line of outside) assert.match(line, /^[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, line);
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
