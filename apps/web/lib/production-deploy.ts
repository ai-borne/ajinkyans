import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sentryRelay } from "./diagnostics-relay";
import { SITE_HOST, SITE_ORIGIN } from "./site-origin.ts";

// The rules of a production deploy (scripts/deploy-production.ts runs it). No message here ever holds a secret's value.

type Values = Readonly<Record<string, string | undefined>>;
export type SecretPlan = { ok: true; secrets: Record<string, string>; notes: string[] } | { ok: false; problems: string[] };

// Right only for a computer in the local file, so the live values come from the code.
const LIVE: Values = { SITE_URL: SITE_ORIGIN, TURNSTILE_HOSTNAMES: SITE_HOST, SERVER_TIMING: "off" };
// The app works without these: it sends no email, and no error reports.
const EMAIL: readonly string[] = ["RESEND_API_KEY", "RESEND_FROM"];
const REPORTS = "SENTRY_DSN";
const OPTIONAL: readonly string[] = [...EMAIL, REPORTS];
const MIN_SECRET_LENGTH = 16;
// Cloudflare's published test keys, which let everybody through.
const TURNSTILE_TEST_KEY = /^[123]x0{10}/;

const tooShort = (value: string) => (value.length < MIN_SECRET_LENGTH ? `is shorter than ${MIN_SECRET_LENGTH} characters` : null);
const isTestKey = (value: string) => (TURNSTILE_TEST_KEY.test(value) ? "is a Turnstile test key, which lets everybody through" : null);
const CHECKS: Readonly<Record<string, (value: string) => string | null>> = {
  SUPABASE_URL: (value) => (value.startsWith("https://") ? null : "is not an https address"),
  TURNSTILE_SECRET: isTestKey,
  TURNSTILE_SITE_KEY: isTestKey,
  IP_HASH_SALT: tooShort,
  GLANCE_TOKEN_SECRET: tooShort,
  PHOTO_LINK_SECRET: tooShort,
  [REPORTS]: (value) => (sentryRelay(value) ? null : "is not the address of a Sentry project"),
};

export function secretNamesOf(env: Readonly<Record<string, { type: string }>>): string[] {
  return Object.entries(env).filter(([, binding]) => binding.type === "secret").map(([name]) => name);
}

function emailNotes(secrets: Record<string, string>): string[] {
  const missing = EMAIL.filter((name) => name in secrets && !secrets[name]);
  if (missing.length > 0) return [`Email stays off: ${missing.join(" and ")} is empty.`];
  const sender = /@([^\s>@]+)>?\s*$/.exec(secrets.RESEND_FROM ?? "")?.[1]?.toLowerCase();
  if (sender === SITE_HOST || sender?.endsWith(`.${SITE_HOST}`)) return [];
  return [`RESEND_FROM is not an address at ${SITE_HOST}. Email works only if Resend has verified the domain it is at.`];
}

const reportNotes = (secrets: Record<string, string>): string[] => (secrets[REPORTS] === "" ? [`Error reports stay off: ${REPORTS} is empty.`] : []);

/** What to send: the names the Worker declares and nothing else, with the local file's values except where they are only local. */
export function planSecrets(names: readonly string[], local: Values): SecretPlan {
  const secrets = Object.fromEntries(names.map((name) => [name, (LIVE[name] ?? local[name] ?? "").trim()]));
  const problems = names.flatMap((name) => {
    const value = secrets[name] ?? "";
    if (!value) return OPTIONAL.includes(name) ? [] : [`${name} is missing.`];
    const problem = CHECKS[name]?.(value);
    return problem ? [`${name} ${problem}.`] : [];
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, secrets, notes: [...emailNotes(secrets), ...reportNotes(secrets)] };
}

/** Lends the secrets to one step as a file only this user can read, and deletes it whatever happens. JSON, so a $ stays a $. */
export async function withSecretsFile<T>(secrets: Record<string, string>, step: (path: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "deploy-"));
  try {
    const path = join(folder, "secrets.json");
    writeFileSync(path, JSON.stringify(secrets), { mode: 0o600 });
    return await step(path);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export const deployUsage = "Options: --deploy (deploy for real; without it this only checks and sends nothing).";

export function parseDeployArgs(argv: readonly string[]): { ok: true; deploy: boolean } | { ok: false; message: string } {
  // pnpm passes on the lone -- that separates its own options from the script's.
  const options = argv[0] === "--" ? argv.slice(1) : argv;
  if (options.length === 0) return { ok: true, deploy: false };
  return options.length === 1 && options[0] === "--deploy" ? { ok: true, deploy: true } : { ok: false, message: deployUsage };
}

export function checkoutProblems(checkout: { status: string; head: string; main: string }): string[] {
  const problems: string[] = [];
  if (checkout.status.trim()) problems.push("There are changes that are not committed.");
  if (checkout.head !== checkout.main) problems.push("This folder is not at the newest commit of main.");
  return problems;
}
