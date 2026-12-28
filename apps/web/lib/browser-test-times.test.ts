import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { refreshTimes } from "./browser-test-times.ts";

// Stands in for GitHub's own command: writes the reports of the run it is asked for, one folder for each upload, as "gh" does.
// Run 7 lost a test.
const STAND_IN = `#!${process.execPath}
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const folder = args[args.indexOf("--dir") + 1];
const run = Number(args[2]);
if (run === 404) { console.error("no such run"); process.exit(1); }
const report = (status, duration, titles) => JSON.stringify({ errors: [], suites: titles.map((title) => ({ title, specs: [{ title, file: title + ".spec.ts", line: 1, tests: [{ projectName: "phone", status, results: [{ duration }] }] }] })) });
const keep = (upload, name, text) => { mkdirSync(join(folder, upload), { recursive: true }); writeFileSync(join(folder, upload, name), text); };
keep("browser-tests-listed", "listed.json", report("skipped", 0, ["a", "b"]));
keep("browser-tests-1", "machine-1.json", report("expected", run * 1000, ["a"]));
if (run !== 7) keep("browser-tests-2", "machine-2.json", report("expected", 1000, ["b"]));
`;

// Integration test: real processes and files, with only GitHub's command stood in for.
describe("refreshing the recorded times", () => {
  const folder = mkdtempSync(join(tmpdir(), "browser-test-times-"));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const gh = join(folder, "gh.mjs");
  const into = join(folder, "times.json");
  const kept = () => readFileSync(into, "utf8");

  beforeEach(() => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(gh, STAND_IN, { mode: 0o755 });
    writeFileSync(into, "{}\n");
  });

  it("writes what each file took in a finished run, or in the middle of several", () => {
    refreshTimes({ gh, runs: ["10"], into });
    assert.deepEqual(JSON.parse(kept()), { "a.spec.ts": { phone: 10 }, "b.spec.ts": { phone: 1 } });
    refreshTimes({ gh, runs: ["10", "20"], into });
    assert.deepEqual(JSON.parse(kept()), { "a.spec.ts": { phone: 15 }, "b.spec.ts": { phone: 1 } });
  });

  it("changes nothing when a run is not there, or did not run every test", () => {
    for (const runs of [["404"], ["7"], ["10", "7"], []]) {
      assert.throws(() => refreshTimes({ gh, runs, into }), JSON.stringify(runs));
      assert.equal(kept(), "{}\n");
    }
  });

  it("takes only GitHub's own number for a run, never something its command could read as an option", () => {
    for (const run of ["--repo=elsewhere", "", "1 2", "abc"]) assert.throws(() => refreshTimes({ gh, runs: [run], into }), /number/, run);
  });
});
