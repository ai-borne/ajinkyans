import { RECORD_LOOKUP_MAX } from "@ajinkyans/core";
import type { DiagnosticReport } from "./diagnostics";
import type { CloudflareEnv } from "./env";
import { deletePhotoObjects, listPhotoObjects, PHOTOS_FOLDER, photoFileKeys, type ListedObject } from "./r2";
import { createServiceClient } from "./service-client";

// Once a day: files in storage that belong to no photograph, such as those of an upload that was cut off before it was saved. The database
// alone says which photographs have no record. A removed or held one has a record, so it is never among them. Until ERASE_STRAY_FILES is "on"
// the job only counts them and writes down which they are (docs/runbooks/photo-copies.md).

export const STRAYS = {
  /** Pages of the list of files, a thousand each, that one night looks through. The next night begins somewhere else. */
  pages: 8,
  /** The most photographs whose files one night erases. Their files are fewer than the watch over the copies worries about. */
  perRun: 8,
  /** So many in one night, and it is rather the records that are missing: nothing is erased, and it is reported. */
  tooMany: 25,
  /** Nothing younger is looked at. A photograph is stored a moment before it is saved. */
  ageMs: 24 * 60 * 60_000,
} as const;

export type StrayWorld = {
  /** The files after this name, in the order of their names. */
  list: (after: string) => Promise<{ objects: readonly ListedObject[]; truncated: boolean }>;
  withoutRecord: (ids: string[]) => Promise<string[]>;
  removeFiles: (keys: string[]) => Promise<void>;
  /** Whether they may be erased, or only counted. */
  erase: boolean;
  /** An id made up for the night: the list is begun there. */
  start: string;
  now: number;
};

export type StrayNight = { photographs: number; strays: string[]; erased: number };

/** Anything but a plain "on" erases nothing. */
export const straysErased = (env: { ERASE_STRAY_FILES?: string }): boolean => env.ERASE_STRAY_FILES === "on";

const ID = /^photos\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\//;

/** The photograph a file is named after, if the name is one the app gives. */
function photographOf(key: string): string | null {
  const id = ID.exec(key)?.[1];
  return id && photoFileKeys(id).includes(key) ? id : null;
}

/** Each photograph that has files in the part of storage this night looks at, and when the newest of them was stored. */
async function newestFiles({ list, start }: StrayWorld): Promise<Map<string, number>> {
  const newest = new Map<string, number>();
  const first = PHOTOS_FOLDER + start;
  let after = first;
  let roundTheEnd = false;
  for (let page = 0; page < STRAYS.pages; page += 1) {
    const { objects, truncated } = await list(after);
    for (const { key, uploaded } of objects) {
      if (roundTheEnd && key > first) return newest;
      const id = photographOf(key);
      if (id) newest.set(id, Math.max(newest.get(id) ?? 0, uploaded.getTime()));
    }
    if (truncated) after = objects.at(-1)!.key;
    else if (roundTheEnd) return newest;
    else [after, roundTheEnd] = [PHOTOS_FOLDER, true];
  }
  return newest;
}

export async function tidyStrays(world: StrayWorld): Promise<StrayNight> {
  const newest = await newestFiles(world);
  const old = [...newest].filter(([, stored]) => world.now - stored > STRAYS.ageMs).map(([id]) => id);
  const strays: string[] = [];
  for (let from = 0; from < old.length; from += RECORD_LOOKUP_MAX) {
    const asked = old.slice(from, from + RECORD_LOOKUP_MAX);
    const missing = new Set(await world.withoutRecord(asked));
    strays.push(...asked.filter((id) => missing.has(id)));
  }
  const due = world.erase && strays.length < STRAYS.tooMany ? strays.slice(0, STRAYS.perRun) : [];
  if (due.length > 0) await world.removeFiles(due.flatMap(photoFileKeys));
  return { photographs: newest.size, strays, erased: due.length };
}

/** One night. It never throws: what went wrong is reported. The line it writes is in the site's own log at Cloudflare. */
export async function runStrayTidy(world: StrayWorld, report: (what: DiagnosticReport) => Promise<void>, write: (line: string) => void = (line) => console.log(line)): Promise<void> {
  try {
    const night = await tidyStrays(world);
    write(JSON.stringify({ strayFiles: { ...night, strays: night.strays.slice(0, STRAYS.tooMany) } }));
    if (night.strays.length >= STRAYS.tooMany) await report({ area: "erasure", step: "behind", count: night.strays.length });
  } catch (error) {
    await report({ area: "erasure", step: "list", error, code: (error as { code?: string } | null)?.code });
  }
}

/** The real pieces. */
export function strayWorld(env: CloudflareEnv): StrayWorld {
  const client = createServiceClient(env);
  return {
    list: (after) => listPhotoObjects(env, after),
    async withoutRecord(ids) {
      const { data, error } = await client.rpc("photos_without_record", { p_ids: ids });
      if (error) throw error;
      return data.map(({ id }) => id);
    },
    removeFiles: (keys) => deletePhotoObjects(env, keys),
    erase: straysErased(env),
    start: crypto.randomUUID(),
    now: Date.now(),
  };
}
