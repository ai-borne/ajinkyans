// Brings the database back from a weekly backup, into a NEW and empty Supabase project. It refuses any other, so it cannot harm the live one.
//
//   pnpm --filter web restore:database -- --backup=<file.dump.gpg> --host=<pooler host> --project=<ref>
//
// The steps before and after it, and when --applied-after is needed: docs/runbooks/restore-database.md. It asks for the backup's passphrase
// and then for the new project's database password; neither is kept or printed. The opened backup lies in a private folder of this
// computer while it runs, and is deleted at the end.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDatabaseRestoreArgs, restoreScript, tooOld } from "../lib/restore-database";
import { root, stop } from "./deploy-steps";

const SUPABASE = join(root, "../../supabase");
const SESSION_PORT = "5432";
const MOST_BYTES = 1024 * 1024 * 1024;

const args = parseDatabaseRestoreArgs(process.argv.slice(2));
if (!args.ok) stop([args.message], 2);
if (tooOld(execFileSync("pg_restore", ["--version"], { encoding: "utf8" }))) stop(["pg_restore on this computer is too old for the backup. The runbook says how to get a newer one."]);

const sqlIn = (folder: string, name: string) => readFileSync(join(SUPABASE, folder, name), "utf8");
const migrations = readdirSync(join(SUPABASE, "migrations")).filter((name) => name.endsWith(".sql")).sort();
const newest = migrations.at(-1)!;

const folder = mkdtempSync(join(tmpdir(), "restore-"));
try {
  const dump = join(folder, "backup.dump");
  const opened = spawnSync("gpg", ["--quiet", "--no-symkey-cache", "--output", dump, "--decrypt", args.backup], { stdio: "inherit" });
  if (opened.status !== 0) throw new Error("The backup could not be opened. Is the passphrase right?");
  const rows = (...what: string[]) => execFileSync("pg_restore", ["--data-only", ...what, "--file=-", dump], { encoding: "utf8", maxBuffer: MOST_BYTES });
  const script = restoreScript({
    migrations,
    appliedAfter: args.appliedAfter,
    read: (name) => sqlIn("migrations", name),
    // Sign-ins that were open are left behind: everybody signs in again.
    data: [rows("--schema=auth", "--table=users", "--table=identities"), rows("--schema=public")],
    check: sqlIn("checks", newest.replace(/\.sql$/, ".post.sql")),
  });
  const file = join(folder, "restore.sql");
  writeFileSync(file, script.join("\n"), { mode: 0o600 });
  const started = Date.now();
  const done = spawnSync("psql", ["-X", "-q", "-h", args.host, "-p", SESSION_PORT, "-U", `postgres.${args.project}`, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", file], {
    stdio: "inherit",
    env: { ...process.env, PGSSLMODE: "require" },
  });
  if (done.status !== 0) throw new Error("The restore stopped. It kept nothing and changed nothing.");
  console.log(`Restored in ${Math.ceil((Date.now() - started) / 1000)} seconds. Every "ok" above must say t. Go on with the runbook.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "The restore stopped.");
  // Not stop(): it would leave before the opened backup below is deleted.
  process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
