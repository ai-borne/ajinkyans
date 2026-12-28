import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { timesFrom } from "./browser-test-share.ts";
import { LISTED_REPORT } from "./browser-test-tally.ts";

// What ci.yml calls the uploads that hold the list and each machine's report.
const UPLOADS = "browser-tests-*";

type Refresh = {
  /** GitHub's own command. */
  gh: string;
  /** The numbers of finished runs of ci.yml. */
  runs: string[];
  into: string;
};

/** Writes how long each file of browser tests took in those runs. Changes nothing unless every test ran and passed in all of them. */
export function refreshTimes({ gh, runs, into }: Refresh): void {
  for (const run of runs) if (!/^\d+$/.test(run)) throw new Error(`A run is named by its number on GitHub, and "${run}" is not one.`);
  const folder = mkdtempSync(join(tmpdir(), "browser-test-reports-"));
  try {
    const reports = runs.map((run) => {
      const place = join(folder, run);
      execFileSync(gh, ["run", "download", run, "--pattern", UPLOADS, "--dir", place], { stdio: ["ignore", "ignore", "pipe"] });
      const files = readdirSync(place, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".json"));
      const read = (listed: boolean) =>
        files.filter((name) => (basename(name) === LISTED_REPORT) === listed).map((name): unknown => JSON.parse(readFileSync(join(place, name), "utf8")));
      return { listed: read(true)[0], machines: read(false) };
    });
    writeFileSync(into, `${JSON.stringify(timesFrom(reports), null, 2)}\n`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
