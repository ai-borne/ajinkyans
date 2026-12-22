import type { CloudflareEnv } from "./env";
import type { EncodedPhoto } from "./image-encode";
import { PATH_BINDING, deletePhotoObjects, photoObjectKeys, putPhotoObject } from "./r2";
import { timed } from "./server-timing";

// A new photograph's three files, saved and discarded together. The keys are built from the photograph's id alone.
export type PhotoCopies = Pick<EncodedPhoto, "thumb" | "display" | "master">;

// Removes the three files of a photograph that was not saved. A file that cannot be removed is left: nothing points at it.
export async function discardPhotoCopies(env: CloudflareEnv, id: string): Promise<void> {
  await deletePhotoObjects(env, Object.values(photoObjectKeys(id))).catch(() => undefined);
}

// Writes the three files at the same time, which is safe because each has its own key and none depends on another. If one
// fails, the others may still be on their way, so every write is waited for before all three are removed: removing sooner
// could leave a file that lands afterwards. A write that failed may have landed too, so its key is removed with the rest.
// The wait is timed as its own step, because the three writes' own times overlap and add up to more than it took.
export async function savePhotoCopies(env: CloudflareEnv, id: string, copies: PhotoCopies): Promise<ReturnType<typeof photoObjectKeys>> {
  const keys = photoObjectKeys(id);
  const writes = await timed("r2-save", PATH_BINDING, () =>
    Promise.allSettled([
      putPhotoObject(env, keys.thumb, copies.thumb),
      putPhotoObject(env, keys.display, copies.display),
      putPhotoObject(env, keys.master, copies.master),
    ]),
  );
  if (writes.some((write) => write.status === "rejected")) {
    await discardPhotoCopies(env, id);
    throw new Error("storage");
  }
  return keys;
}
