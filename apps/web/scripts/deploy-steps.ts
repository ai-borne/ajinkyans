import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";
import { checkoutProblems } from "../lib/production-deploy";

// What the commands that work with the real Cloudflare account share. No value read here is ever printed.

export const root = join(import.meta.dirname, "..");
export const ACCOUNT = "CLOUDFLARE_ACCOUNT_ID";
export const NO_ACCOUNT = `${ACCOUNT} is missing from apps/web/.env.`;

export function stop(problems: readonly string[], code = 1): never {
  for (const problem of problems) console.error(problem);
  process.exit(code);
}

/** Read as a file, so that a value exported in the shell can never replace one. */
export const readEnvFile = (name: string) => {
  const path = join(root, name);
  return existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
};

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

/** The commit to deploy. Stops unless this folder is the newest main, with nothing changed. */
export function checkedCommit(): string {
  git("fetch", "--quiet", "origin", "main");
  const head = git("rev-parse", "HEAD");
  const problems = checkoutProblems({ status: git("status", "--porcelain"), head, main: git("rev-parse", "origin/main") });
  if (problems.length > 0) stop(problems);
  return head;
}

export function run(command: string, args: string[], env: NodeJS.ProcessEnv, cwd = root): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`${args[0]} stopped with code ${code ?? "none"}.`))));
  });
}

const require = createRequire(import.meta.url);
const cfPackage = require.resolve("cf/package.json");
/** Cloudflare's own command, the version this repository names. Run it with process.execPath. */
export const cfBin = join(dirname(cfPackage), (JSON.parse(readFileSync(cfPackage, "utf8")) as { bin: { cf: string } }).bin.cf);
