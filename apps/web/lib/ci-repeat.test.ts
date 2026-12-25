import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

// The job that runs every browser test many times over, to find one that fails only now and then. It proves something about CI
// only while it runs them exactly as CI does, so the two are compared here.
const workflows = join(import.meta.dirname, "../../../.github/workflows");
const repeat = readFileSync(join(workflows, "repeat-browser-tests.yml"), "utf8");
const ci = readFileSync(join(workflows, "ci.yml"), "utf8");
const line = (text: string, start: string) => text.split("\n").find((one) => one.trim().startsWith(start))?.trim();

describe("the job that repeats the browser tests", () => {
  it("runs only when somebody starts it, for a number of rounds from a short list", () => {
    assert.match(repeat, /^on:\n {2}workflow_dispatch:\n/m);
    assert.doesNotMatch(repeat, /pull_request|push:|schedule:/);
    assert.match(repeat, /type: choice/);
  });

  it("uses CI's own image, machines and command", () => {
    for (const start of ["image:", "options: --init", "shard:"]) {
      assert.ok(line(ci, start), start);
      assert.equal(line(repeat, start), line(ci, start), start);
    }
    assert.match(repeat, /pnpm --filter web test:e2e --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}/);
    assert.ok(repeat.indexOf("run: pnpm --filter web build") < repeat.indexOf("test:e2e"));
  });

  it("goes on after a failure, to find every one, and still ends in failure", () => {
    assert.match(repeat, /fail-fast: false/);
    assert.match(repeat, /\|\| failed=\$\(\(failed \+ 1\)\)/);
    assert.match(repeat, /test "\$failed" -eq 0$/m);
    assert.doesNotMatch(repeat, /continue-on-error|--retries|--workers|--grep|--project/);
  });

  it("can only read the code, knows no secret, and takes what was typed as a value and never as a command", () => {
    assert.match(repeat, /^permissions:\n {2}contents: read\n\n/m);
    assert.equal(repeat.split("permissions:").length - 1, 1);
    assert.match(repeat, /persist-credentials: false/);
    assert.doesNotMatch(repeat, /secrets\.|github\.token|GITHUB_TOKEN/);
    assert.match(repeat, /^ {10}ROUNDS: \$\{\{ inputs\.rounds \}\}$/m);
    assert.equal(repeat.split("inputs.").length - 1, 1);
    assert.equal(line(repeat, "uses: actions/checkout"), line(ci, "uses: actions/checkout"));
  });
});
