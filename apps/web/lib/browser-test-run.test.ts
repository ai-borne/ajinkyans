import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { DEFAULT_PARTS, partsAsked, runBrowserTests, runShare } from "./browser-test-run.ts";
import { TIMES_FILE } from "./browser-test-share.ts";
import { E2E_PART, MAX_PARTS } from "./e2e-env.ts";

describe("how many parts are asked for", () => {
  it("is the measured best number, unless the person names another", () => {
    assert.equal(partsAsked([]), DEFAULT_PARTS);
    assert.equal(partsAsked(["2"]), 2);
    assert.ok(DEFAULT_PARTS > 1 && DEFAULT_PARTS <= MAX_PARTS);
  });

  it("is refused if it is not a number of parts, or if anything else is passed that could leave tests out", () => {
    for (const args of [["0"], [String(MAX_PARTS + 1)], ["two"], [""], ["--project=chromium"], ["2", "--grep=landing"]]) {
      assert.throws(() => partsAsked(args), /parts/, JSON.stringify(args));
    }
  });
});

// Stands in for Playwright: "--list" writes four tests as listed, each in its own file, and a part writes the ones on the list it is
// handed. PLAN, a file beside it, says what goes wrong. A part ends only once every part has started, so parts run in turn would
// never finish.
const STAND_IN = `#!${process.execPath}
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const here = import.meta.dirname;
const args = process.argv.slice(2);
const plan = JSON.parse(readFileSync(join(here, "plan.json"), "utf8"));
const report = (status, titles) => writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({
  errors: [],
  suites: titles.map((title) => ({ title: title + ".spec.ts", specs: [{ title, file: title + ".spec.ts", line: 1, tests: [{ projectName: "phone", status }] }] })),
}));
const ALL = ["a", "b", "c", "d"];
if (args.includes("--list")) {
  writeFileSync(join(here, "call-list.json"), JSON.stringify({ args }));
  if (plan.listFails) { console.log("cannot list"); process.exit(1); }
  report("skipped", ALL);
  console.log("a line for every test");
} else {
  const given = (name) => args.find((arg) => arg.startsWith(name)).slice(name.length);
  const part = Number(/part-(\\d+)$/.exec(given("--output="))[1]);
  const share = readFileSync(given("--test-list="), "utf8").split("\\n").filter(Boolean).map((line) => /^\\[phone\\] › (.)\\.spec\\.ts$/.exec(line)[1]);
  writeFileSync(join(here, "call-part-" + part + ".json"), JSON.stringify({ args, share, part: process.env.${E2E_PART} }));
  const started = () => readdirSync(here).filter((name) => name.startsWith("call-part-")).length;
  const until = async (ready) => { for (let tries = 0; !ready() && tries < 400; tries += 1) await new Promise((resolve) => setTimeout(resolve, 25)); if (!ready()) process.exit(3); };
  if (plan.untilStopped) {
    process.once("SIGINT", () => { writeFileSync(join(here, "stopped-" + part), ""); process.exit(130); });
    writeFileSync(join(here, "waiting-" + part), "");
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  await until(() => started() === plan.parts);
  console.log("part " + part + " says hello");
  console.error("part " + part + " complains");
  report("expected", share.filter((title) => title !== plan.lost).concat(part === 1 && plan.twice ? [plan.twice] : []));
  if (plan.fails === part) process.exit(1);
}
`;

// Integration test: real processes and the real count check, with only Playwright stood in for.
describe("a full run", () => {
  const web = mkdtempSync(join(tmpdir(), "browser-test-run-"));
  after(() => rmSync(web, { recursive: true, force: true }));
  const playwright = join(web, "stand-in", "playwright.mjs");
  const beside = (name: string) => join(web, "stand-in", name);
  const call = (name: string) => JSON.parse(readFileSync(beside(`call-${name}.json`), "utf8")) as { args: string[]; share: string[]; part?: string };

  beforeEach(() => {
    rmSync(web, { recursive: true, force: true });
    mkdirSync(join(web, "stand-in"), { recursive: true });
    writeFileSync(playwright, STAND_IN, { mode: 0o755 });
  });

  async function run(plan: object, parts = 2, stop?: AbortSignal) {
    writeFileSync(beside("plan.json"), JSON.stringify({ parts, ...plan }));
    const said: string[] = [];
    const passed = await runBrowserTests({ playwright, web, parts, stop, say: (line) => said.push(line) });
    return { passed, said: said.join("\n") };
  }

  it("passes when the parts, side by side, ran every listed test once", async () => {
    const { passed, said } = await run({}, 4);
    assert.ok(passed, said);
    assert.match(said, /All 4 browser tests ran once and passed/);
  });

  const keepTimes = (times: Record<string, number>) => {
    mkdirSync(join(web, "e2e"));
    writeFileSync(join(web, TIMES_FILE), JSON.stringify(Object.fromEntries(Object.entries(times).map(([title, phone]) => [`${title}.spec.ts`, { phone }]))));
  };

  it("shares the tests by the times kept from an earlier run, so one long file is not given company", async () => {
    keepTimes({ a: 10, b: 10, c: 100, d: 10 });
    const { passed, said } = await run({});
    assert.ok(passed, said);
    assert.deepEqual([call("part-1").share, call("part-2").share], [["c"], ["a", "b", "d"]]);
  });

  it("gives each part its own place and folder, so no part wipes or answers for another, and nothing that could leave a test out", async () => {
    await run({});
    for (const part of [1, 2]) {
      const { args, part: place } = call(`part-${part}`);
      const list = `--test-list=${join(web, "test-results/shares", `${part}.txt`)}`;
      assert.deepEqual(args, ["test", "--forbid-only", list, `--output=${join(web, "test-results", `part-${part}`)}`, "--reporter=list,json"]);
      assert.equal(place, String(part));
    }
  });

  it("refuses a test.only in the list and in every part, or the list would shrink with the run and the count still match", async () => {
    await run({});
    for (const name of ["list", "part-1", "part-2"]) assert.ok(call(name).args.includes("--forbid-only"), name);
  });

  it("fails and names a test that no part ran, though every part passed", async () => {
    const { passed, said } = await run({ lost: "c" });
    assert.equal(passed, false);
    assert.match(said, /never ran.*› c/);
  });

  it("fails and names a test that two parts ran", async () => {
    const { passed, said } = await run({ twice: "b" });
    assert.equal(passed, false);
    assert.match(said, /more than once.*› b/);
  });

  it("fails when one part fails, even if its results look complete, and lets the others finish", async () => {
    const { passed, said } = await run({ fails: 1 });
    assert.equal(passed, false);
    assert.match(said, /\[part 2\] part 2 says hello/);
  });

  it("starts no part when the tests cannot be listed", async () => {
    const { passed } = await run({ listFails: true });
    assert.equal(passed, false);
    assert.equal(existsSync(beside("call-part-1.json")), false);
  });

  it("never counts results left by an earlier run", async () => {
    const old = join(web, "test-results", "reports");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "machine-9.json"), JSON.stringify({ suites: [{ title: "a.spec.ts", specs: [{ title: "c", file: "c.spec.ts", line: 1, tests: [{ projectName: "phone", status: "expected" }] }] }] }));
    const { passed, said } = await run({ lost: "c" });
    assert.equal(passed, false, said);
  });

  it("shows what each part says, and which part said it, errors too", async () => {
    const { said } = await run({});
    assert.match(said, /^\[part 1\] part 1 says hello$/m);
    assert.match(said, /^\[part 2\] part 2 complains$/m);
  });

  it("does not print the whole list first, but does show why it could not be made", async () => {
    assert.doesNotMatch((await run({})).said, /a line for every test/);
    assert.match((await run({ listFails: true })).said, /^\[list\] cannot list$/m);
  });

  // CI's way: each machine runs one share, and the last job compares them all (scripts/check-browser-tests.ts).
  it("runs one machine's share by itself, and between them the machines run every test once", async () => {
    keepTimes({ a: 10, b: 10, c: 100, d: 10 });
    writeFileSync(beside("plan.json"), JSON.stringify({ parts: 1 }));
    const ran: string[] = [];
    for (const machine of [1, 2, 3]) {
      rmSync(beside(`call-part-${machine - 1}.json`), { force: true });
      assert.ok(await runShare({ playwright, web, machine, machines: 3, say: () => {} }));
      const { args, share, part } = call(`part-${machine}`);
      assert.ok(args.includes("--forbid-only"));
      assert.equal(part, undefined, "a machine has all the ports to itself, so it is never given a part's");
      assert.ok(existsSync(join(web, `test-results/reports/machine-${machine}.json`)));
      ran.push(...share);
    }
    assert.deepEqual(ran.sort(), ["a", "b", "c", "d"]);
  });

  it("fails that machine when its share fails, or when the tests cannot be listed", async () => {
    for (const plan of [{ parts: 1, fails: 1 }, { parts: 1, listFails: true }]) {
      writeFileSync(beside("plan.json"), JSON.stringify(plan));
      assert.equal(await runShare({ playwright, web, machine: 1, machines: 2, say: () => {} }), false);
    }
  });

  it("asks every part to stop when it is stopped, and waits, so no server is left on a port", async () => {
    const stop = new AbortController();
    const running = run({ untilStopped: true }, 2, stop.signal);
    while (![1, 2].every((part) => existsSync(beside(`waiting-${part}`)))) await new Promise((resolve) => setTimeout(resolve, 25));
    stop.abort();
    assert.equal((await running).passed, false);
    for (const part of [1, 2]) assert.ok(existsSync(beside(`stopped-${part}`)), `part ${part}`);
  });
});

describe("the scripts that run the browser tests", () => {
  it("fail before they run or clear anything when they are asked for something else", () => {
    for (const [script, words] of [["run-browser-tests", /parts/], ["run-browser-test-share", /machine/]] as const) {
      const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, `../scripts/${script}.ts`), "--grep=landing"], { encoding: "utf8" });
      assert.notEqual(status, 0, script);
      assert.match(stderr, words);
    }
  });
});
