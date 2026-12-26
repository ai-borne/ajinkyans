// Deploys the site for real: checks this folder and the secrets, builds, then sends the app and its secrets together.
// They go together because Cloudflare takes no secret for a Worker that does not exist yet, and refuses a first deploy without them.
//
//   Check only (sends nothing):  pnpm --filter web deploy:production
//   For real:                    pnpm --filter web deploy:production -- --deploy
//
// The secrets come from .dev.vars, read as a file so that a value exported in the shell can never replace one. Which ones are
// sent, and which take a live value instead, is in lib/production-deploy.ts. Names are printed, values never. The Cloudflare
// account is CLOUDFLARE_ACCOUNT_ID in .env. The source maps go to Sentry and never to the site (lib/source-maps.ts). At the end it asks the live site for its scripts until the new version is everywhere, and
// only then says that phones may open it (lib/live-site.ts). How to undo a deploy: docs/runbooks/first-deploy.md.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseEnv } from "node:util";
import config from "../cloudflare.config.ts";
import { builtFiles, liveSiteProblems, untilReady, type Ask } from "../lib/live-site";
import { checkoutProblems, parseDeployArgs, planSecrets, secretNamesOf, withSecretsFile } from "../lib/production-deploy";
import { SITE_ORIGIN } from "../lib/site-origin";
import { mapsIn, setMapsAside, sourceMapPlan, uploadSteps } from "../lib/source-maps";

const root = join(import.meta.dirname, "..");
const OUTPUT = join(root, ".cloudflare/output/v1/workers/default");
const ASSETS = join(OUTPUT, "assets");
const ACCOUNT = "CLOUDFLARE_ACCOUNT_ID";

function stop(problems: readonly string[], code = 1): never {
  for (const problem of problems) console.error(problem);
  process.exit(code);
}

const readEnvFile = (name: string) => {
  const path = join(root, name);
  return existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
};
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`${args[0]} stopped with code ${code ?? "none"}.`))));
  });
}

const args = parseDeployArgs(process.argv.slice(2));
if (!args.ok) stop([args.message], 2);

const local = readEnvFile(".dev.vars");
const plan = planSecrets(secretNamesOf(config.worker.env as Record<string, { type: string }>), local);
const maps = sourceMapPlan(local);
const account = readEnvFile(".env")[ACCOUNT];
if (!plan.ok || !account) stop([...(plan.ok ? [] : plan.problems), ...(account ? [] : [`${ACCOUNT} is missing from apps/web/.env.`])]);

console.log(`Ready to send: ${Object.keys(plan.secrets).join(", ")}.`);
for (const note of [...plan.notes, ...maps.notes]) console.log(note);

git("fetch", "--quiet", "origin", "main");
const head = git("rev-parse", "HEAD");
const problems = checkoutProblems({ status: git("status", "--porcelain"), head, main: git("rev-parse", "origin/main") });
if (problems.length > 0) stop(problems);

if (!args.deploy) {
  console.log("Checked only. Nothing was sent. Add -- --deploy to deploy.");
  process.exit(0);
}

const require = createRequire(import.meta.url);
const cfPackage = require.resolve("cf/package.json");
const cfBin = join(dirname(cfPackage), (JSON.parse(readFileSync(cfPackage, "utf8")) as { bin: { cf: string } }).bin.cf);
const env = { ...process.env, [ACCOUNT]: account, APP_RELEASE: head, SOURCE_MAPS: maps.env ? "on" : "" };

// The site works without this, so a fault here is said and does not stop the deploy. A map left where the site would serve it does.
async function sendMaps(sentry: Record<string, string>): Promise<void> {
  const aside = mkdtempSync(join(tmpdir(), "maps-"));
  try {
    setMapsAside(OUTPUT, aside);
    for (const step of uploadSteps(aside, head)) await run("pnpm", ["exec", "sentry", ...step], { ...process.env, ...sentry });
  } catch (error) {
    console.error(`The source maps did NOT reach Sentry: ${error instanceof Error ? error.message : "it stopped"}. Its reports of this version will not name our own lines.`);
  } finally {
    rmSync(aside, { recursive: true, force: true });
  }
}

// Ctrl-C reaches the step that is running and stops it. This process stays just long enough to delete the secrets file.
const SIGNALS = ["SIGINT", "SIGTERM"] as const;
const stayAlive = () => undefined;
for (const signal of SIGNALS) process.on(signal, stayAlive);

const askLive: Ask = async (path) => {
  const response = await fetch(`${SITE_ORIGIN}${path}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  return { status: response.status, cacheControl: response.headers.get("cache-control"), text: () => response.text() };
};

try {
  await run("pnpm", ["build"], env);
  if (maps.env) await sendMaps(maps.env);
  if (mapsIn(ASSETS).length > 0) throw new Error("There are source maps among the files the site would serve. Nothing was deployed.");
  await withSecretsFile(plan.secrets, (path) =>
    run(process.execPath, [cfBin, "deploy", "--prebuilt", "--mode", "production", "--message", head, "--secrets-file", path], env),
  );
  for (const signal of SIGNALS) process.off(signal, stayAlive);
  console.log(`Sent to ${SITE_ORIGIN}. Do not open it on a phone yet: checking that the new version is everywhere.`);
  const built = builtFiles(ASSETS);
  const wrong = await untilReady({ look: () => liveSiteProblems(askLive, built), wait, say: console.log });
  if (wrong.length > 0) throw new Error(["The new version was sent, but the live site is NOT ready:", ...wrong, "What to do: docs/runbooks/first-deploy.md, \"If something is wrong after a deploy\"."].join("\n"));
  console.log(`Deployed: ${SITE_ORIGIN} is ready to open on phones.`);
} catch (error) {
  stop([error instanceof Error ? error.message : "The deploy stopped."]);
}
