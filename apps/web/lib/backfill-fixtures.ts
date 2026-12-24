import { legacyDisplayKey, photoObjectKeys } from "./r2.ts";
import type { BackfillDeps, BackfillPhoto, BackfillSave } from "./thumbnail-backfill.ts";

export const ids = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
  "00000000-0000-4000-8000-000000000003",
];

export const OLD_DISPLAY_BYTES = 2_500_000;
export const NEW_DISPLAY_BYTES = 200_000;
export const THUMB_BYTES = 30_000;
// A turned master has a different length from the stand-in master, so a test can tell it was replaced.
export const TURNED_MASTER_BYTES = 5;

// A photograph saved before this phase: no thumbnail, no size, and a lossless WebP display file.
export function photo(id: string, extra: Partial<BackfillPhoto> = {}): BackfillPhoto {
  return {
    id,
    display_key: legacyDisplayKey(id),
    master_key: photoObjectKeys(id).master,
    thumb_key: null,
    width: null,
    height: null,
    ...extra,
  };
}

// A small stand-in for the database and the bucket, so a run can be repeated and watched.
export function world(initial: BackfillPhoto[], overrides: Partial<BackfillDeps> = {}) {
  const rows = new Map(initial.map((row) => [row.id, { ...row }]));
  const objects = new Map<string, Uint8Array>();
  const sizes = new Map<string, number>();
  for (const row of initial) {
    objects.set(row.master_key, new Uint8Array([9, 9, 9, 9]));
    sizes.set(row.display_key, OLD_DISPLAY_BYTES);
  }
  const log: string[] = [];
  const saved: { id: string; values: BackfillSave }[] = [];
  const formats: string[] = [];
  const deps: BackfillDeps = {
    listPhotos: async () => [...rows.values()].map((row) => ({ ...row })),
    readObject: async (key) => {
      log.push(`read ${key}`);
      return objects.get(key) ?? null;
    },
    objectSize: async (key) => sizes.get(key) ?? null,
    encodeCopies: () => ({
      display: new Uint8Array(NEW_DISPLAY_BYTES),
      thumb: new Uint8Array(THUMB_BYTES),
      width: 4096,
      height: 3072,
    }),
    // A photograph stored at 4096x3072 and turned a quarter has 3072x4096 sides. The format each master was asked for is kept.
    reorient: (_master, _orientation, format) => {
      formats.push(format);
      return {
      master: new Uint8Array(TURNED_MASTER_BYTES),
      display: new Uint8Array(NEW_DISPLAY_BYTES),
      thumb: new Uint8Array(THUMB_BYTES),
      width: 3072,
      height: 4096,
      };
    },
    putObject: async (key, bytes) => {
      log.push(`put ${key}`);
      objects.set(key, bytes);
    },
    saveRow: async (id: string, values: BackfillSave) => {
      log.push(`save ${id}`);
      saved.push({ id, values });
      const row = rows.get(id);
      if (row) Object.assign(row, values);
    },
    ...overrides,
  };
  return { deps, rows, objects, sizes, log, saved, formats };
}
