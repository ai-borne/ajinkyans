import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { tallyProblems, testsIn } from "./browser-test-tally.ts";

// The browser tests are split over several machines. These prove that a split which loses, repeats or skips a test is caught.
const spec = (id: string, status: string, ...browsers: string[]) => ({
  title: `title ${id}`,
  file: "a.spec.ts",
  line: 7,
  tests: (browsers.length > 0 ? browsers : ["phone"]).map((projectName) => ({ projectName, status })),
});
const report = (status: string, ...ids: string[]) => ({ errors: [], suites: [{ title: "a.spec.ts", specs: ids.map((id) => spec(id, status)) }] });
// "playwright test --list" runs nothing, so it marks every test as skipped.
const listed = report("skipped", "a", "b", "c", "d");
const passed = (...ids: string[]) => report("expected", ...ids);

describe("testsIn", () => {
  it("finds the tests inside groups at any depth", () => {
    const inner = { title: "inner", specs: [spec("c", "flaky")] };
    const nested = { suites: [{ title: "a.spec.ts", specs: [spec("a", "expected")], suites: [{ title: "outer", specs: [spec("b", "expected")], suites: [inner] }] }] };
    assert.deepEqual(testsIn(nested), [
      { name: "[phone] a.spec.ts:7 › title a", status: "expected" },
      { name: "[phone] a.spec.ts:7 › outer › title b", status: "expected" },
      { name: "[phone] a.spec.ts:7 › outer › inner › title c", status: "flaky" },
    ]);
  });

  it("counts a test once for each browser, because Playwright writes them together under one title", () => {
    const together = { suites: [{ title: "a.spec.ts", specs: [spec("a", "expected", "phone", "laptop")] }] };
    assert.deepEqual(testsIn(together).map(({ name }) => name), ["[phone] a.spec.ts:7 › title a", "[laptop] a.spec.ts:7 › title a"]);
  });

  it("refuses something that is not a Playwright report, rather than counting it as no tests", () => {
    for (const bad of [null, [], "", {}, { suites: 3 }, { suites: [{ specs: [{ title: "no result" }] }] }]) {
      assert.throws(() => testsIn(bad), /Playwright report/, JSON.stringify(bad));
    }
  });
});

describe("tallyProblems", () => {
  it("finds nothing wrong when every listed test passed once, on whichever machine", () => {
    assert.deepEqual(tallyProblems(listed, [passed("a", "c"), passed("d", "b")]), []);
  });

  it("names a test that no machine ran, as when a machine is left out", () => {
    const problems = tallyProblems(listed, [passed("a", "b"), passed("c")]);
    assert.ok(problems.some((problem) => /never ran/.test(problem) && problem.includes("title d")), problems.join("\n"));
    assert.ok(problems.some((problem) => /4 .*3/.test(problem)), "the two counts are shown");
  });

  it("names a test that ran twice, even when the total still matches", () => {
    const problems = tallyProblems(listed, [passed("a", "b"), passed("b", "c")]);
    assert.ok(problems.some((problem) => /more than once/.test(problem) && problem.includes("title b")), problems.join("\n"));
    assert.ok(problems.some((problem) => /never ran/.test(problem) && problem.includes("title d")), problems.join("\n"));
  });

  it("tells the same test in two browsers apart, so one cannot stand in for the other", () => {
    const both = { suites: [{ title: "a.spec.ts", specs: [spec("a", "skipped", "phone", "laptop")] }] };
    const problems = tallyProblems(both, [passed("a"), passed("a")]);
    assert.ok(problems.some((problem) => /never ran/.test(problem) && problem.includes("[laptop]")), problems.join("\n"));
  });

  it("names a test that ran but is not on the list", () => {
    const problems = tallyProblems(listed, [passed("a", "b", "c", "d", "e")]);
    assert.ok(problems.some((problem) => /not on the list/.test(problem) && problem.includes("title e")), problems.join("\n"));
  });

  it("accepts only a pass: skipped, failed and passed-on-retry are all named", () => {
    for (const status of ["skipped", "unexpected", "flaky"]) {
      const problems = tallyProblems(listed, [passed("a", "b", "c"), report(status, "d")]);
      assert.ok(problems.some((problem) => problem.includes(status) && problem.includes("title d")), status);
    }
  });

  it("refuses an empty list, or no results, because then it would prove nothing", () => {
    assert.ok(tallyProblems(passed(), [passed()]).length > 0);
    assert.ok(tallyProblems(listed, []).length > 0);
  });

  it("reports an error that Playwright met outside any test", () => {
    const broken = { ...passed("a", "b", "c", "d"), errors: [{ message: "could not load b.spec.ts" }] };
    assert.ok(tallyProblems(listed, [broken]).some((problem) => problem.includes("could not load b.spec.ts")));
    assert.ok(tallyProblems({ ...listed, errors: [{ message: "bad list" }] }, [passed("a", "b", "c", "d")]).some((problem) => problem.includes("bad list")));
  });
});

// Integration test of the command CI's last job runs, started the way CI starts it: plain Node.js and no installed package.
describe("scripts/check-browser-tests.ts", () => {
  const folder = mkdtempSync(join(tmpdir(), "browser-tests-"));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const save = (name: string, data: unknown) => writeFileSync(join(folder, name), JSON.stringify(data));
  const run = (...args: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, "../scripts/check-browser-tests.ts"), ...args], { encoding: "utf8" });

  it("fails while a machine's results are missing, and passes once they are all there", () => {
    save("listed.json", listed);
    save("machine-1.json", passed("a", "b"));
    const missing = run(folder);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /never ran.*title c/);
    save("machine-2.json", passed("c", "d"));
    const complete = run(folder);
    assert.equal(complete.status, 0, complete.stderr);
    assert.match(complete.stdout, /All 4 browser tests/);
  });

  it("fails when it is given no folder, or one without the list", () => {
    assert.notEqual(run().status, 0);
    assert.notEqual(run(tmpdir()).status, 0);
  });
});
