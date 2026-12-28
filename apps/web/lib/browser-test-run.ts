import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { type Piece, TIMES_FILE, type Times, shareOut, testList } from "./browser-test-share.ts";
import { LISTED_REPORT } from "./browser-test-tally.ts";
import { E2E_PART, partNumber } from "./e2e-env.ts";

// Runs the browser tests in shares of about the same length (lib/browser-test-share.ts), one test at a time within a share. On one
// computer, all the shares run side by side, each with its own servers, fake database, ports and folders (lib/e2e-env.ts), and then
// each test on the unsplit list is checked to have run once. On CI (.github/workflows/ci.yml) each machine runs one share, and the
// last job makes that check.

// Measured: docs/audits/local-browser-tests-results.md.
export const DEFAULT_PARTS = 5;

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
  say: (line: string) => void;
  /** Stops every part and waits for it to close its servers. */
  stop?: AbortSignal;
};

type Say = Run["say"];
type Command = { command: string; args: string[]; env?: Record<string, string>; say: Say };

async function pass(output: Readable, say: Say): Promise<void> {
  for await (const line of createInterface({ input: output })) say(line);
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

function browserTests({ playwright, web, say, stop }: Run) {
  const results = join(web, RESULTS);
  const reports = join(results, "reports");
  const lists = join(results, "shares");
  rmSync(results, { recursive: true, force: true });
  for (const folder of [reports, lists]) mkdirSync(folder, { recursive: true });

  async function succeeds({ command, args, env, say: hear }: Command): Promise<boolean> {
    const child = spawn(command, args, { cwd: web, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const end = () => child.kill(STOP);
    stop?.addEventListener("abort", end);
    const ended = new Promise<number | null>((resolve, reject) => child.once("error", reject).once("close", resolve));
    const [code] = await Promise.all([ended, pass(child.stdout, hear), pass(child.stderr, hear)]);
    stop?.removeEventListener("abort", end);
    return code === 0;
  }
  const run = (report: string, args: string[], hear: Say, env?: Record<string, string>) =>
    succeeds({
      command: playwright,
      args: ["test", "--forbid-only", ...args],
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reports, report) },
      say: hear,
    });

  return {
    /** Every test, shared out, or nothing if the tests could not be listed. */
    async shares(count: number): Promise<Piece[][] | null> {
      // A line for every test, which nobody needs unless making the list failed.
      const list: string[] = [];
      if (!(await run(LISTED_REPORT, ["--list", "--reporter=json"], (line) => list.push(line)))) {
        for (const line of list) say(`[list] ${line}`);
        return null;
      }
      const times = join(web, TIMES_FILE);
      return shareOut(readJson(join(reports, LISTED_REPORT)), existsSync(times) ? (readJson(times) as Times) : {}, count);
    },

    async share(number: number, pieces: Piece[], hear: Say, env?: Record<string, string>): Promise<boolean> {
      const list = join(lists, `${number}.txt`);
      writeFileSync(list, testList(pieces));
      const started = performance.now();
      const args = [`--test-list=${list}`, `--output=${join(results, `part-${number}`)}`, "--reporter=list,json"];
      const passed = await run(`machine-${number}.json`, args, hear, env);
      const expected = Math.round(pieces.reduce((sum, { seconds }) => sum + seconds, 0));
      hear(`${passed ? "passed" : "FAILED"} after ${Math.round((performance.now() - started) / 1000)} s (${expected} s of tests expected)`);
      return passed;
    },

    complete: () => succeeds({ command: process.execPath, args: [CHECK, reports], say: (line) => say(`[check] ${line}`) }),
  };
}

/** True only if every part passed and together they ran every test on the unsplit list, once each. */
export async function runBrowserTests({ parts, ...run }: Run & { parts: number }): Promise<boolean> {
  const tests = browserTests(run);
  const shares = await tests.shares(parts);
  if (!shares) return false;
  const passed = await Promise.all(
    shares.map((pieces, index) => tests.share(index + 1, pieces, (line) => run.say(`[part ${index + 1}] ${line}`), { [E2E_PART]: String(index + 1) })),
  );
  return (await tests.complete()) && passed.every(Boolean);
}

/** One of CI's machines: only its own share. That every test ran somewhere is for the last job to say. */
export async function runShare({ machine, machines, ...run }: Run & { machine: number; machines: number }): Promise<boolean> {
  const tests = browserTests(run);
  const share = (await tests.shares(machines))?.[machine - 1];
  return share ? tests.share(machine, share, run.say) : false;
}
