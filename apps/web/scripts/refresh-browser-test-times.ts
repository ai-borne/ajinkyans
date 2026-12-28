// Refreshes the recorded times that decide which machine runs which browser test, from one or more finished CI runs. Do it when
// CI's machines no longer end at about the same moment. An old time only makes a run slower, so it is never urgent.
//
//   pnpm --filter web test:e2e:times <run number> [another run number ...]
//
// The number is the last part of the run's address on GitHub. It needs GitHub's "gh" command, signed in.
import { join } from "node:path";
import { TIMES_FILE } from "../lib/browser-test-share.ts";
import { refreshTimes } from "../lib/browser-test-times.ts";

refreshTimes({ gh: "gh", runs: process.argv.slice(2), into: join(import.meta.dirname, "..", TIMES_FILE) });
console.log(`Wrote ${TIMES_FILE}.`);
