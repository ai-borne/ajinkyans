import { readdirSync } from "node:fs";
import { join } from "node:path";
import { BUILT_FOLDER, WORKERS_FOLDER } from "./built-files.ts";

// The last step of a production deploy (scripts/deploy-production.ts): is the new version everywhere, so that a phone may open the
// site? A deploy takes a moment to spread, and a page opened in that moment can ask for a script that is not there yet.

export type Ask = (path: string) => Promise<{ status: number; cacheControl: string | null; text: () => Promise<string> }>;

const LOGIN = "/login";
const FOLDERS = [`${BUILT_FOLDER}/chunks`, `${BUILT_FOLDER}/css`, WORKERS_FOLDER];
const NAMED = /_next\/static\/(?:chunks|css)\/[\w.-]+\.(?:js|css)\b/g;

export const ROUND_EVERY_MS = 5_000;
export const MAX_ROUNDS = 60;
/** One place may answer from the old version and the new in turn, so one clean round can be luck. */
export const CLEAN_ROUNDS = 3;

/** The scripts, stylesheets and HEIC decoder of a build, by the addresses a phone asks for. `assets` is the folder they were built into. */
export const builtFiles = (assets: string): string[] =>
  FOLDERS.flatMap((folder) =>
    readdirSync(join(assets, folder))
      .filter((name) => /\.(?:js|css|wasm)$/.test(name))
      .map((name) => `/${folder}/${name}`),
  );

async function missingScriptProblems(ask: Ask): Promise<string[]> {
  const path = `/_next/static/chunks/made-up-${crypto.randomUUID()}.js`;
  const { status, cacheControl } = await ask(path);
  if (status === 404 && cacheControl?.includes("no-store")) return [];
  return [`A made-up script answers ${status} with "${cacheControl ?? "no Cache-Control"}", and not 404 with no-store. A phone could keep that answer.`];
}

async function loginPageProblems(ask: Ask, built: ReadonlySet<string>): Promise<string[]> {
  const page = await ask(LOGIN);
  if (page.status !== 200) return [`${LOGIN} answers ${page.status}.`];
  const named = new Set(((await page.text()).match(NAMED) ?? []).map((name) => `/${name}`));
  if (![...named].some((name) => name.endsWith(".js"))) return [`${LOGIN} names no script.`];
  const strange = [...named].filter((name) => !built.has(name));
  return strange.length > 0 ? [`${LOGIN} is not the new version yet: it asks for ${strange[0]}.`] : [];
}

async function fileProblems(ask: Ask, path: string): Promise<string[]> {
  const { status } = await ask(path);
  return status === 200 ? [] : [`${path} answers ${status}.`];
}

/**
 * What is wrong with the live site, or nothing. `built` is every script and stylesheet of the version just sent. All of them are asked
 * for, not only the login page's: a member's phone needs the others, and no signed-out page names those.
 */
export async function liveSiteProblems(ask: Ask, built: readonly string[]): Promise<string[]> {
  if (built.length === 0) return ["The build has no scripts to look for."];
  const checks = [missingScriptProblems(ask), loginPageProblems(ask, new Set(built)), ...built.map((path) => fileProblems(ask, path))];
  const settled = await Promise.allSettled(checks);
  return settled.flatMap((one) => (one.status === "fulfilled" ? one.value : [`No answer: ${String(one.reason)}`]));
}

/** Looks until several rounds in a row are clean. Gives back what is still wrong when the time is over, or nothing. */
export async function untilReady(world: { look: () => Promise<string[]>; wait: (ms: number) => Promise<unknown>; say: (line: string) => void }): Promise<string[]> {
  let clean = 0;
  let last = "";
  for (let round = 1; ; round += 1) {
    const problems = await world.look();
    clean = problems.length === 0 ? clean + 1 : 0;
    if (clean === CLEAN_ROUNDS) return [];
    if (round === MAX_ROUNDS) return problems.length > 0 ? problems : ["The site was right only at the very end. Look once more."];
    const [first = "", ...others] = problems;
    const line = others.length > 0 ? `${first} And ${others.length} more.` : first;
    if (line && line !== last) world.say(`Still spreading. ${line}`);
    last = line || last;
    await world.wait(ROUND_EVERY_MS);
  }
}
