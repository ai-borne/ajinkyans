// Brings photographs back from the vault into live storage: one, or every one that is missing.
//
//   Look only (changes nothing):  pnpm --filter web restore:photos -- --photo=<id>     or  --all
//   For real:                     the same, with --restore at the end
//
// All the options are in lib/restore-photos.ts, and when to use which is in docs/runbooks/photo-copies.md. Only photographs the database
// still shows are brought back, so one that was removed stays removed. The vault is only read. It uses your Cloudflare sign-in for this
// folder and needs no storage key. The database's address and key come from .dev.vars; no value is ever printed.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { storedContentType } from "../lib/r2";
import { parseRestoreArgs, planRestore, restoreSets, type Listing } from "../lib/restore-photos";
import vault from "../vault/cloudflare.config.ts";
import { ACCOUNT, NO_ACCOUNT, cfBin, readEnvFile, root, stop } from "./deploy-steps";

const PAGE = 1000;
const IDS_AT_ONCE = 100;
const MOST_BYTES = 64 * 1024 * 1024;
const [LIVE, COPIES] = [vault.worker.env.PHOTOS_BUCKET, vault.worker.env.VAULT_BUCKET].map(({ name }) => String(name)) as [string, string];

const args = parseRestoreArgs(process.argv.slice(2));
if (!args.ok) stop([args.message], 2);
const account = readEnvFile(".env")[ACCOUNT];
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!account || !url || !key) stop([...(account ? [] : [NO_ACCOUNT]), ...(url && key ? [] : ["The database's address or key is missing from apps/web/.dev.vars."])]);
const database = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const ask = promisify(execFile);
const storage = (action: string, bucket: string, ...rest: string[]) =>
  ask(process.execPath, [cfBin, "r2", "objects", action, "--bucket-name", bucket, ...rest], {
    cwd: root,
    env: { ...process.env, [ACCOUNT]: account },
    encoding: "buffer",
    maxBuffer: MOST_BYTES,
  }).then(({ stdout }) => stdout);

async function list(bucket: string, folder: string): Promise<Listing> {
  const files: Listing = new Map();
  const prefix = `${folder}photos/${args.ok && args.photo ? `${args.photo}/` : ""}`;
  for (let after = ""; ; ) {
    const page = JSON.parse((await storage("list", bucket, "--prefix", prefix, "--per-page", String(PAGE), ...(after ? ["--start-after", after] : []))).toString("utf8")) as { key: string; etag: string }[];
    for (const file of page) files.set(file.key.slice(folder.length), file.etag);
    if (page.length < PAGE) return files;
    after = page.at(-1)!.key;
  }
}

/** Those of these photographs that the database still shows. */
async function stillShown(ids: string[]): Promise<Set<string>> {
  const shown = new Set<string>();
  for (let from = 0; from < ids.length; from += IDS_AT_ONCE) {
    const { data, error } = await database.from("photos").select("id").in("id", ids.slice(from, from + IDS_AT_ONCE)).is("deleted_at", null);
    if (error) throw new Error("The database could not be read. Nothing was changed.");
    for (const { id } of data) shown.add(id as string);
  }
  return shown;
}

const folder = mkdtempSync(join(tmpdir(), "restore-"));
try {
  const sets = [];
  for (const set of restoreSets(Date.now(), args.set)) sets.push({ folder: set, files: await list(COPIES, set) });
  const ids = [...new Set(sets.flatMap(({ files }) => [...files.keys()].map((name) => name.split("/")[1] ?? "")))].filter(Boolean);
  const wanted = await stillShown(ids);
  const steps = planRestore({ sets, live: await list(LIVE, ""), wanted, replace: args.replace });
  for (const { folder: set, files } of sets) if (files.size > 0) console.log(`${set} holds ${files.size} files.`);
  console.log(`${ids.length} photographs have copies, and ${wanted.size} of them are still shown. Files to bring back: ${steps.length}.`);
  if (args.restore) {
    const path = join(folder, "photo");
    for (const { from, to } of steps) {
      writeFileSync(path, await storage("get", COPIES, from), { mode: 0o600 });
      await storage("put", LIVE, to, "--file", path, "--content-type", storedContentType(to));
    }
    const live = await list(LIVE, "");
    const wrong = steps.filter(({ to, etag }) => live.get(to) !== etag);
    if (wrong.length > 0) throw new Error(`${wrong.length} of ${steps.length} files are NOT back as they were. Run this again.`);
    console.log(`Done: ${steps.length} files are back, each the same as its copy.`);
  } else {
    console.log("Looked only. Nothing was changed. Add --restore to bring them back.");
  }
} catch (error) {
  // The command's own words can hold a file's name, so only ours are printed.
  console.error(error instanceof Error && !("cmd" in error) ? error.message : 'Cloudflare refused or did not answer. Check the sign-in: README, "The Cloudflare account".');
  // Not stop(): it would leave before the photograph's file below is deleted.
  process.exitCode = 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
