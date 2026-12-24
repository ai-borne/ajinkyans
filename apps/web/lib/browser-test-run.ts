import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { LISTED_REPORT } from "./browser-test-tally.ts";
import { E2E_PART, partNumber } from "./e2e-env.ts";

// Every browser test on this computer, shared between parts that run side by side as CI's machines do
// (.github/workflows/ci.yml): the same Playwright split, then the same check that each test on the unsplit list ran once.
// Each part has its own servers, fake database, ports and folders (lib/e2e-env.ts) and still runs one test at a time.

// Measured: docs/audits/local-browser-tests-results.md.
export const DEFAULT_PARTS = 4;

const RESULTS = "test-results";
const CHECK = join(import.meta.dirname, "../scripts/check-browser-tests.ts");
// Playwright closes its servers when it is asked to stop this way, and not when it is ended with SIGTERM.
const STOP = "SIGINT";

/** The number of parts named on the command line. Nothing else may be passed on, or a filter could leave tests out unseen. */
export function partsAsked(args: string[]): number {
  if (args.length > 1) throw new Error("Name only the number of parts. To run some of the tests, use test:e2e.");
  return args[0] === undefined ? DEFAULT_PARTS : partNumber(args[0]);
}

type Run = {
  playwright: string;
  /** The web app's folder. */
  web: string;
  parts: number;
  say: (line: string) => void;
  /** Stops every part and waits for it to close its servers. */
  stop?: AbortSignal;
};

type Say = Run["say"];
type Command = { command: string; args: string[]; env?: Record<string, string>; say: Say };

async function pass(output: Readable, say: Say): Promise<void> {
  for await (const line of createInterface({ input: output })) say(line);
}

/** True only if every part passed and together they ran every test on the unsplit list, once each. */
export async function runBrowserTests({ playwright, web, parts, say, stop }: Run): Promise<boolean> {
  const results = join(web, RESULTS);
  const reports = join(results, "reports");
  rmSync(results, { recursive: true, force: true });
  mkdirSync(reports, { recursive: true });

  async function succeeds({ command, args, env, say: hear }: Command): Promise<boolean> {
    const child = spawn(command, args, { cwd: web, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const end = () => child.kill(STOP);
    stop?.addEventListener("abort", end);
    const ended = new Promise<number | null>((resolve, reject) => child.once("error", reject).once("close", resolve));
    const [code] = await Promise.all([ended, pass(child.stdout, hear), pass(child.stderr, hear)]);
    stop?.removeEventListener("abort", end);
    return code === 0;
  }
  const browserTests = (report: string, args: string[], hear: Say, env?: Record<string, string>) =>
    succeeds({
      command: playwright,
      args: ["test", "--forbid-only", ...args],
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reports, report) },
      say: hear,
    });

  // A line for every test, which nobody needs unless making the list failed.
  const list: string[] = [];
  if (!(await browserTests(LISTED_REPORT, ["--list", "--reporter=json"], (line) => list.push(line)))) {
    for (const line of list) say(`[list] ${line}`);
    return false;
  }

  const runPart = async (part: number) => {
    const hear: Say = (line) => say(`[part ${part}] ${line}`);
    const started = performance.now();
    const share = [`--shard=${part}/${parts}`, `--output=${join(results, `part-${part}`)}`, "--reporter=list,json"];
    const passed = await browserTests(`machine-${part}.json`, share, hear, { [E2E_PART]: String(part) });
    hear(`${passed ? "passed" : "FAILED"} after ${Math.round((performance.now() - started) / 1000)} s`);
    return passed;
  };
  const passed = await Promise.all(Array.from({ length: parts }, (_, index) => runPart(index + 1)));
  const complete = await succeeds({ command: process.execPath, args: [CHECK, reports], say: (line) => say(`[check] ${line}`) });
  return complete && passed.every(Boolean);
}
