// Runs every browser test on this computer in parts, side by side, and fails unless each test ran exactly once and passed.
//
//   pnpm --filter web build && pnpm --filter web test:e2e:all [parts]
//
// CI does the same over several machines (scripts/run-browser-test-share.ts). For one file or one browser, use test:e2e.
import { join } from "node:path";
import { partsAsked, runBrowserTests } from "../lib/browser-test-run.ts";

const parts = partsAsked(process.argv.slice(2));
const web = join(import.meta.dirname, "..");
const stop = new AbortController();
// Ctrl-C reaches every part by itself, so this only waits for them to close their servers.
process.on("SIGINT", () => {});
process.once("SIGTERM", () => stop.abort());

const started = performance.now();
const passed = await runBrowserTests({ playwright: join(web, "node_modules/.bin/playwright"), web, parts, say: console.log, stop: stop.signal });
console.log(`${passed ? "Passed" : "FAILED"} in ${parts} parts after ${Math.round((performance.now() - started) / 1000)} s`);
if (!passed) process.exitCode = 1;
