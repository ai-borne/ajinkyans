import { tallyProblems, timedTestsIn } from "./browser-test-tally.ts";

// Shares the browser tests between CI's machines, or the parts of a run on one computer, by how long they took before, so that all
// of them end at about the same moment. The smallest piece is one file in one set-up (a browser and a screen size). Every piece
// comes from Playwright's own list of tests, and the times only choose its machine: a wrong, old or missing time can make a run
// slower, never lose a test. lib/browser-test-tally.ts proves that afterwards.

/** Seconds, by file and then by set-up. Kept in TIMES_FILE, which "pnpm --filter web test:e2e:times" refreshes. */
export type Times = Record<string, Record<string, number>>;
export type Piece = { file: string; project: string; seconds: number };

/** Inside the web app. */
export const TIMES_FILE = "e2e/browser-test-times.json";

// For a file never timed. Most tests take about one second; guessing too much only gives a machine less beside it.
export const CAREFUL_SECONDS_A_TEST = 2;

// One that took next to nothing is still kept as a time, or it would be guessed at as if it were new.
const SHORTEST = 0.1;

const isTime = (seconds: unknown): seconds is number => typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0;

function secondsFor(file: string, project: string, tests: number, times: Times): number {
  const recorded = times[file] ?? {};
  if (isTime(recorded[project])) return recorded[project];
  const elsewhere = Object.values(recorded).filter(isTime);
  return elsewhere.length > 0 ? Math.max(...elsewhere) : tests * CAREFUL_SECONDS_A_TEST;
}

const lineOf = ({ file, project }: Omit<Piece, "seconds">) => `[${project}] › ${file}`;
const keyOf = ({ file, project }: Omit<Piece, "seconds">) => `${file} ${project}`;

function totals<Test extends { file: string; project: string }>(tests: Test[], amount: (test: Test) => number) {
  const found = new Map<string, { file: string; project: string; total: number }>();
  for (const test of tests) {
    const { file, project } = test;
    const total = (found.get(keyOf(test))?.total ?? 0) + amount(test);
    found.set(keyOf(test), { file, project, total });
  }
  return [...found.values()];
}

/** What each machine runs: the longest piece first, each to the machine with the least to do so far. */
export function shareOut(listed: unknown, times: Times, machines: number): Piece[][] {
  const pieces = totals(timedTestsIn(listed), () => 1)
    .map(({ file, project, total }): Piece => ({ file, project, seconds: secondsFor(file, project, total, times) }))
    .sort((a, b) => b.seconds - a.seconds || (keyOf(a) < keyOf(b) ? -1 : 1));
  const shares = Array.from({ length: machines }, () => ({ seconds: 0, pieces: [] as Piece[] }));
  for (const piece of pieces) {
    const freest = shares.reduce((least, share) => (share.seconds < least.seconds ? share : least));
    freest.pieces.push(piece);
    freest.seconds += piece.seconds;
  }
  return shares.map((share) => share.pieces);
}

/** A share as the file Playwright's --test-list reads: "[set-up] › file" on each line, which takes in every test of that file. */
export const testList = (share: Piece[]): string => share.map((piece) => `${lineOf(piece)}\n`).join("");

/** The times to keep, from the reports of one or more finished runs. Refuses a run in which a test was lost or failed. */
export function timesFrom(runs: Array<{ listed: unknown; machines: unknown[] }>): Times {
  if (runs.length === 0) throw new Error("Name at least one finished run.");
  const problems = runs.flatMap(({ listed, machines }) => tallyProblems(listed, machines));
  if (problems.length > 0) throw new Error(`These times cannot be used:\n${problems.join("\n")}`);

  const taken = runs.flatMap(({ machines }) => totals(machines.flatMap(timedTestsIn), ({ seconds }) => seconds));
  const times: Times = {};
  for (const { file, project, total } of totals(taken, (piece) => piece.total).sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1))) {
    const found = taken.filter((piece) => piece.file === file && piece.project === project).length;
    (times[file] ??= {})[project] = Math.max(SHORTEST, Math.round((total / found) * 10) / 10);
  }
  return times;
}

/** "3/12" on the command line: the third of twelve machines. Nothing else may be passed, or a filter could leave tests out unseen. */
export function machineAsked(args: string[]): { machine: number; machines: number } {
  const [machine = 0, machines = 0] = (/^(\d+)\/(\d+)$/.exec(args[0] ?? "") ?? []).slice(1).map(Number);
  if (args.length !== 1 || machine < 1 || machine > machines) throw new Error('Name only the machine and how many there are, such as "3/12".');
  return { machine, machines };
}
