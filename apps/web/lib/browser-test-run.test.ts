import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { DEFAULT_PARTS, partsAsked, runBrowserTests } from "./browser-test-run.ts";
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

// Stands in for Playwright: "--list" writes four tests as listed, and a part writes the ones that are its share. PLAN, a file
// beside it, says what goes wrong. A part ends only once every part has started, so parts run in turn would never finish.
const STAND_IN = `#!${process.execPath}
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const here = import.meta.dirname;
const args = process.argv.slice(2);
const plan = JSON.parse(readFileSync(join(here, "plan.json"), "utf8"));
const report = (status, titles) => writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({
  errors: [],
  suites: [{ title: "a.spec.ts", specs: titles.map((title) => ({ title, file: "a.spec.ts", line: 1, tests: [{ projectName: "phone", status }] })) }],
}));
const ALL = ["a", "b", "c", "d"];
if (args.includes("--list")) {
  writeFileSync(join(here, "call-list.json"), JSON.stringify({ args }));
  if (plan.listFails) { console.log("cannot list"); process.exit(1); }
  report("skipped", ALL);
  console.log("a line for every test");
} else {
  const [part, parts] = /^--shard=(\\d+)\\/(\\d+)$/.exec(args.find((arg) => arg.startsWith("--shard="))).slice(1).map(Number);
  writeFileSync(join(here, "call-part-" + part + ".json"), JSON.stringify({ args, part: process.env.${E2E_PART} }));
  const started = () => readdirSync(here).filter((name) => name.startsWith("call-part-")).length;
  const until = async (ready) => { for (let tries = 0; !ready() && tries < 400; tries += 1) await new Promise((resolve) => setTimeout(resolve, 25)); if (!ready()) process.exit(3); };
  if (plan.untilStopped) {
    process.once("SIGINT", () => { writeFileSync(join(here, "stopped-" + part), ""); process.exit(130); });
    writeFileSync(join(here, "waiting-" + part), "");
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  await until(() => started() === parts);
  console.log("part " + part + " says hello");
  console.error("part " + part + " complains");
  report("expected", ALL.filter((title, index) => index % parts === part - 1 && title !== plan.lost).concat(part === 1 && plan.twice ? [plan.twice] : []));
  if (plan.fails === part) process.exit(1);
}
`;

// Integration test: real processes and the real count check, with only Playwright stood in for.
describe("a full run", () => {
  const web = mkdtempSync(join(tmpdir(), "browser-test-run-"));
  after(() => rmSync(web, { recursive: true, force: true }));
  const playwright = join(web, "stand-in", "playwright.mjs");
  const beside = (name: string) => join(web, "stand-in", name);
  const call = (name: string) => JSON.parse(readFileSync(beside(`call-${name}.json`), "utf8")) as { args: string[]; part?: string };

  beforeEach(() => {
    rmSync(web, { recursive: true, force: true });
    mkdirSync(join(web, "stand-in"), { recursive: true });
    writeFileSync(playwright, STAND_IN, { mode: 0o755 });
  });

  async function run(plan: object, parts = 2, stop?: AbortSignal) {
    writeFileSync(beside("plan.json"), JSON.stringify(plan));
    const said: string[] = [];
    const passed = await runBrowserTests({ playwright, web, parts, stop, say: (line) => said.push(line) });
    return { passed, said: said.join("\n") };
  }

  it("passes when the parts, side by side, ran every listed test once", async () => {
    const { passed, said } = await run({}, 4);
    assert.ok(passed, said);
    assert.match(said, /All 4 browser tests ran once and passed/);
  });

  it("gives each part its share, its own place and its own folder, so no part wipes or answers for another", async () => {
    await run({});
    for (const part of [1, 2]) {
      const { args, part: place } = call(`part-${part}`);
      assert.ok(args.includes(`--shard=${part}/2`));
      assert.ok(args.includes(`--output=${join(web, "test-results", `part-${part}`)}`));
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
    writeFileSync(join(old, "machine-9.json"), JSON.stringify({ suites: [{ title: "a.spec.ts", specs: [{ title: "c", file: "a.spec.ts", line: 1, tests: [{ projectName: "phone", status: "expected" }] }] }] }));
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

  it("asks every part to stop when it is stopped, and waits, so no server is left on a port", async () => {
    const stop = new AbortController();
    const running = run({ untilStopped: true }, 2, stop.signal);
    while (![1, 2].every((part) => existsSync(beside(`waiting-${part}`)))) await new Promise((resolve) => setTimeout(resolve, 25));
    stop.abort();
    assert.equal((await running).passed, false);
    for (const part of [1, 2]) assert.ok(existsSync(beside(`stopped-${part}`)), `part ${part}`);
  });
});

describe("scripts/run-browser-tests.ts", () => {
  it("fails before it runs or clears anything when it is asked for something other than a number of parts", () => {
    const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, "../scripts/run-browser-tests.ts"), "--grep=landing"], { encoding: "utf8" });
    assert.notEqual(status, 0);
    assert.match(stderr, /parts/);
  });
});
