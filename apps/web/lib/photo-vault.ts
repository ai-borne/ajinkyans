import { PHOTO_COPY_DAYS } from "@ajinkyans/core";
import type { DiagnosticReport } from "./diagnostics";

// The second copy of every photograph. A program of its own (vault/worker.ts) runs this once an hour. Each week has a full set of its
// own: a photograph is copied to the week's set once, and again to the next week's. Cloudflare locks every copy for VAULT.lockDays, so
// nothing can delete or change it, and takes it away after VAULT.keptDays (docs/runbooks/photo-copies.md has both settings). So there is
// no code here that deletes: a photograph that a member removed is simply in no new set, and its last copy goes by itself.

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
// 1 January 1970 was a Thursday, three days after a Monday.
const MONDAY_SHIFT = 3;
const PHOTOS = "photos/";

export const VAULT = {
  /** Cloudflare's lock and lifecycle rule on the bucket. They are set by hand, and read back in the runbook. */
  lockDays: PHOTO_COPY_DAYS,
  keptDays: PHOTO_COPY_DAYS,
  /** The most files one round copies: each is two calls to storage, and Cloudflare allows 10,000 calls a round. */
  copies: 4_000,
  /** A round stops here and goes on in the next. Cloudflare stops it for good after 15 minutes. */
  roundMs: 10 * 60_000,
  /** Copies under way at the same moment. Cloudflare holds back more than six. */
  atOnce: 5,
  /** As many photographs' files gone from storage within a week, and as large a part of all, is worth a look. */
  goneFiles: 30,
  gonePart: 0.1,
} as const;

type Meta = { contentType?: string };
type Page = { objects: { key: string }[]; truncated: boolean; cursor?: string };
type Lists = { list: (which: { prefix: string; cursor?: string }) => Promise<Page> };
/** The photographs members see. Only read. */
export type LiveBucket = Lists & { get: (key: string) => Promise<{ body: ReadableStream; etag: string; httpMetadata?: Meta } | null> };
/** Where the copies go. Only added to. */
export type VaultBucket = Lists & { put: (key: string, body: ReadableStream, options: { httpMetadata?: Meta }) => Promise<{ etag: string } | null> };

export type VaultRound = {
  copied: number;
  failed: number;
  /** The first thing that went wrong with a file. */
  error: unknown;
  /** Some are left for the next round. */
  unfinished: boolean;
  /** Files in the week's set before this round, as far as it looked, and how many of them are no longer in live storage. */
  inSet: number;
  gone: number;
  /** How long ago the week began. */
  age: number;
};

const weekStart = (now: number): number => {
  const day = Math.floor(now / DAY_MS);
  return (day - ((day + MONDAY_SHIFT) % WEEK_DAYS)) * DAY_MS;
};

/** The folder of the week's set, named by its Monday. */
export const vaultSet = (now: number): string => `sets/${new Date(weekStart(now)).toISOString().slice(0, 10)}/`;

/** The names of the photographs' files in a bucket, in order, without the folder of the set. */
async function* fileNames(bucket: Lists, folder = ""): AsyncGenerator<string, undefined> {
  let cursor: string | undefined;
  do {
    const page: Page = await bucket.list({ prefix: folder + PHOTOS, cursor });
    for (const { key } of page.objects) yield key.slice(folder.length);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

type World = { photos: LiveBucket; vault: VaultBucket; now: number; clock: () => number; copies?: number };

/** Copies what the week's set does not have yet. Both lists come in the same order, so they are walked side by side. */
export async function fillVault({ photos, vault, now, clock, copies = VAULT.copies }: World): Promise<VaultRound> {
  const folder = vaultSet(now);
  const missing: string[] = [];
  const round: VaultRound = { copied: 0, failed: 0, error: undefined, unfinished: false, inSet: 0, gone: 0, age: now - weekStart(now) };

  const copiesThere = fileNames(vault, folder);
  let there = await copiesThere.next();
  const pass = async () => {
    round.inSet += 1;
    there = await copiesThere.next();
  };
  for await (const name of fileNames(photos)) {
    while (!there.done && there.value < name) {
      round.gone += 1;
      await pass();
    }
    if (!there.done && there.value === name) {
      await pass();
    } else if (missing.length < copies) {
      missing.push(name);
    } else {
      round.unfinished = true;
      break;
    }
  }
  while (!round.unfinished && !there.done) {
    round.gone += 1;
    await pass();
  }

  const copy = async (name: string) => {
    const photo = await photos.get(name);
    // Deleted since it was listed.
    if (!photo) return;
    const kept = await vault.put(folder + name, photo.body, { httpMetadata: photo.httpMetadata });
    if (kept?.etag !== photo.etag) throw new Error("copy");
    round.copied += 1;
  };
  const stopAt = clock() + VAULT.roundMs;
  const work = async () => {
    for (let name = missing.shift(); name !== undefined; name = missing.shift()) {
      if (clock() >= stopAt) {
        round.unfinished = true;
        return;
      }
      await copy(name).catch((error: unknown) => {
        round.failed += 1;
        round.error ??= error;
      });
    }
  };
  await Promise.all(Array.from({ length: VAULT.atOnce }, work));
  return round;
}

/** What of a round somebody should hear about. */
export function vaultFaults({ failed, error, unfinished, age, inSet, gone }: VaultRound): DiagnosticReport[] {
  return [
    ...(failed > 0 ? [{ area: "vault", step: "copy", error } as const] : []),
    ...(unfinished && age > DAY_MS ? [{ area: "vault", step: "behind" } as const] : []),
    ...(gone >= Math.max(VAULT.goneFiles, inSet * VAULT.gonePart) ? [{ area: "vault", step: "gone" } as const] : []),
  ];
}
