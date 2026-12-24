// The last step of CI: fails unless the machines that shared the browser tests ran all of them, once each, and all passed.
//
//   node scripts/check-browser-tests.ts <folder>
//
// The folder holds Playwright's JSON reports: listed.json (every test, from an unsplit "playwright test --list") and one
// machine-N.json from each machine. It needs only Node.js, no installed package, so the last job stays quick.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tallyProblems, testsIn } from "../lib/browser-test-tally.ts";

const LISTED = "listed.json";

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder that holds the reports.");

const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), "utf8"));
const listed = read(LISTED);
const machines = readdirSync(folder).filter((name) => name !== LISTED).sort();

const problems = tallyProblems(listed, machines.map(read));
for (const name of machines) console.log(`${name}: ${testsIn(read(name)).length} tests`);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`All ${testsIn(listed).length} browser tests ran once and passed, the same number as the unsplit list.`);
}
