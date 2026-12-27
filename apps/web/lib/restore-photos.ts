import { photoIdPattern } from "@ajinkyans/core";
import { VAULT, vaultSet } from "./photo-vault";
import { photoFileKeys } from "./r2";

// The rules of bringing photographs back from the vault (scripts/restore-photos.ts does it). How to use it: docs/runbooks/photo-copies.md.

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const SET_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Files by name, each with the mark storage gives what is in it. */
export type Listing = Map<string, string>;
export type RestoreStep = { from: string; to: string; etag: string };
type Wanted = { photo: string | null; set: string | null; replace: boolean; restore: boolean };

export const restoreUsage =
  "Options: --photo=<id> or --all, then if you like --set=<the Monday, as 2026-12-21>, --replace (also files that are there but differ; needs --set), --restore (do it; without it this only looks).";

export function parseRestoreArgs(argv: readonly string[]): ({ ok: true } & Wanted) | { ok: false; message: string } {
  const refused = { ok: false, message: restoreUsage } as const;
  const asked: Wanted = { photo: null, set: null, replace: false, restore: false };
  let all = false;
  // pnpm passes on the lone -- that separates its own options from the script's.
  for (const option of argv[0] === "--" ? argv.slice(1) : argv) {
    const [name, value] = option.split("=", 2);
    if (option === "--all") all = true;
    else if (option === "--replace") asked.replace = true;
    else if (option === "--restore") asked.restore = true;
    else if (name === "--photo" && value && photoIdPattern.test(value)) asked.photo = value;
    else if (name === "--set" && value && SET_DAY.test(value)) asked.set = value;
    else return refused;
  }
  // Which week to trust is a person's to say when what is there now is wrong: the newest copies may be copies of the damage.
  if (all === (asked.photo !== null) || (asked.replace && !asked.set)) return refused;
  return { ok: true, ...asked };
}

/** The folders to look in, the newest week first. One more than can still be there, for a copy that is about to go. */
export function restoreSets(now: number, set: string | null): string[] {
  if (set) return [`sets/${set}/`];
  const weeks = Math.ceil(VAULT.keptDays / WEEK_DAYS) + 1;
  return Array.from({ length: weeks }, (_, back) => vaultSet(now - back * WEEK_DAYS * DAY_MS));
}

type Found = { sets: { folder: string; files: Listing }[]; live: Listing; wanted: ReadonlySet<string>; replace: boolean };

/** What to bring back. `wanted` is the photographs the database still shows, so nothing that was removed ever returns. */
export function planRestore({ sets, live, wanted, replace }: Found): RestoreStep[] {
  return [...wanted].flatMap((id) =>
    photoFileKeys(id).flatMap((to) => {
      const set = sets.find(({ files }) => files.has(to));
      const etag = set?.files.get(to);
      if (!set || etag === undefined) return [];
      const there = live.get(to);
      return there === undefined || (replace && there !== etag) ? [{ from: set.folder + to, to, etag }] : [];
    }),
  );
}
