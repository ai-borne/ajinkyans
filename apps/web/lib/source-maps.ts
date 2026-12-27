import { appendFileSync, cpSync, globSync, mkdirSync, renameSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { BUILT_FOLDER } from "./built-files.ts";

// The source maps of a deploy (scripts/deploy-production.ts). With them Sentry can say which line of our own code broke. They go there
// and nowhere else: the site must never serve one.

const PROJECT = "ajinkyans";
const KEY = "SENTRY_AUTH_TOKEN";
const ORGANISATION = "SENTRY_ORG";
const MAP = ".map";
const SCRIPT_NAMES = "**/*.js.map";
// The pages' scripts and those of the workers they start.
const BROWSER = { folder: "browser", from: `assets/${BUILT_FOLDER}`, prefix: `app:///${BUILT_FOLDER}/` };
const WORKER = { folder: "worker", from: "bundle", prefix: "app:///worker/" };

type Values = Readonly<Record<string, string | undefined>>;

/** What Sentry's upload tool is run with, or nothing when a setting is missing. Both are in .dev.vars, and no Worker is ever sent them. */
export function sourceMapPlan(local: Values): { env: Record<string, string> | null; notes: string[] } {
  const settings: Record<string, string> = { [KEY]: local[KEY]?.trim() ?? "", [ORGANISATION]: local[ORGANISATION]?.trim() ?? "" };
  const missing = Object.keys(settings).filter((name) => !settings[name]);
  if (missing.length > 0) return { env: null, notes: [`Error reports will not name our own lines: ${missing.join(" and ")} is empty.`] };
  return { env: { ...settings, SENTRY_PROJECT: PROJECT, SENTRY_CLI_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" }, notes: [] };
}

export const mapsIn = (folder: string): string[] => globSync(`**/*${MAP}`, { cwd: folder });

/** Moves the browser's maps out of what the site serves, and copies the Worker's, each beside a copy of its script. */
export function setMapsAside(output: string, aside: string): void {
  const place = (from: string, folder: string, map: string) => {
    const to = join(aside, folder, relative(from, map));
    mkdirSync(dirname(to), { recursive: true });
    cpSync(map.slice(0, -MAP.length), to.slice(0, -MAP.length));
    return to;
  };
  const served = join(output, BROWSER.from);
  for (const name of globSync(SCRIPT_NAMES, { cwd: served })) {
    const to = place(served, BROWSER.folder, join(served, name));
    renameSync(join(served, name), to);
    // The script the site serves does not say that there is a map.
    appendFileSync(to.slice(0, -MAP.length), `\n//# sourceMappingURL=${basename(name)}\n`);
  }
  const run = join(output, WORKER.from);
  for (const name of globSync(SCRIPT_NAMES, { cwd: run })) cpSync(join(run, name), place(run, WORKER.folder, join(run, name)));
}

/** The steps of Sentry's tool. The names are those the reports use (packages/core/src/diagnostics.ts), and no script is changed. */
export const uploadSteps = (aside: string, release: string): string[][] =>
  [BROWSER, WORKER].map(({ folder, prefix }) => [
    "sourcemap", "upload", join(aside, folder), "--release", release, "--url-prefix", prefix, "--no-rewrite",
  ]);
