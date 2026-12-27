import type { DiagnosticReport } from "./diagnostics";
import type { CloudflareEnv } from "./env";
import { PHOTOS_PER_ROUND, deletePhotoObjects, photoFileKeys } from "./r2";
import { createServiceClient } from "./service-client";

// Once a day the files of photographs that were removed a while ago are erased from storage. Which ones are due is the database's to say
// (removed_photo_ids): it holds the days, and an id is all that comes from it, so the names of the files are always built here.

export type ErasureWorld = {
  due: (limit: number) => Promise<string[]>;
  removeFiles: (keys: string[]) => Promise<void>;
  note: (ids: string[]) => Promise<void>;
};

/** The most rounds in one day. What is left is due again tomorrow. */
export const ERASE_ROUNDS = 20;

/** Erases what is due and says how many photographs that was. A file already gone counts as erased, so doing one twice is harmless. */
export async function erasePhotos({ due, removeFiles, note }: ErasureWorld): Promise<number> {
  let erased = 0;
  for (let round = 0; round < ERASE_ROUNDS; round += 1) {
    const ids = await due(PHOTOS_PER_ROUND);
    if (ids.length === 0) break;
    await removeFiles(ids.flatMap(photoFileKeys));
    await note(ids);
    erased += ids.length;
    if (ids.length < PHOTOS_PER_ROUND) break;
  }
  return erased;
}

export const runErasure = (world: ErasureWorld, report: (what: DiagnosticReport) => Promise<void>): Promise<void> =>
  erasePhotos(world).then(
    () => undefined,
    (error: unknown) => report({ area: "erasure", step: "erase", error, code: (error as { code?: string } | null)?.code }),
  );

/** The real pieces. */
export function erasureWorld(env: CloudflareEnv): ErasureWorld {
  const client = createServiceClient(env);
  return {
    async due(limit) {
      const { data, error } = await client.rpc("removed_photo_ids", { p_limit: limit });
      if (error) throw error;
      return data.map(({ id }) => id);
    },
    removeFiles: (keys) => deletePhotoObjects(env, keys),
    async note(ids) {
      const { error } = await client.rpc("note_photos_erased", { p_ids: ids });
      if (error) throw error;
    },
  };
}
