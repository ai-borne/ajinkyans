// Runs one machine's share of the browser tests, as each of CI's machines does (.github/workflows/ci.yml).
//
//   pnpm --filter web build && pnpm --filter web test:e2e:share 3/12
//
// To run them all on this computer, use test:e2e:all.
import { join } from "node:path";
import { runShare } from "../lib/browser-test-run.ts";
import { machineAsked } from "../lib/browser-test-share.ts";

const asked = machineAsked(process.argv.slice(2));
const web = join(import.meta.dirname, "..");
if (!(await runShare({ playwright: join(web, "node_modules/.bin/playwright"), web, ...asked, say: console.log }))) process.exitCode = 1;
