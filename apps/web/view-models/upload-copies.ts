import { copy } from "@/content/copy";
import { withinSignOutWait } from "@/lib/sign-out-wait";
import { UploadFailure } from "@/lib/upload-failure";
import type { UnsentPhoto, UploadStore } from "@/lib/upload-store";
import type { PreparedUpload } from "./prepare-upload";

type Item = { id: string; file: File };
type Make = (item: Item) => Promise<PreparedUpload>;

/**
 * The smaller copies of the photographs being sent. They are made ready one after another, without waiting for any to be sent, and each
 * is put on the device (lib/upload-store.ts) as soon as it is ready, so the app can be closed from then on. Sending takes them from there,
 * one at a time, instead of holding them all in memory. A device that keeps none is only ever one photograph ahead of the sending.
 */
export function createUploadCopies({
  store,
  describe,
  isRemoved,
  onKept,
}: {
  store: () => UploadStore;
  /** What is written down beside a photograph's copies. */
  describe: (item: Item) => Omit<UnsentPhoto, "captureDay" | "thumb">;
  isRemoved: (id: string) => boolean;
  /** From now on the app can be closed without losing it. */
  onKept: (id: string) => void;
}) {
  // By the photograph's own id in the list: what it is called on the device, and whether its file is still here to open again.
  const kept = new Map<string, { key: string; captureDay: string | null; hasFile: boolean }>();
  let ready = new Map<string, { made: Promise<PreparedUpload | null>; taken: () => void }>();
  // What the device has been told to let go of, and has not answered about yet.
  const leaving = new Set<Promise<void>>();
  let make: Make = () => Promise.reject(new UploadFailure("tryAgain", copy.upload.failed));

  /** Nothing once the device has it. */
  async function makeReady(item: Item): Promise<PreparedUpload | null> {
    const { id } = item;
    if (isRemoved(id)) return null;
    if (kept.has(id)) {
      await store().reword(describe(item));
      onKept(id);
      return null;
    }
    const photo = await make(item);
    if (isRemoved(id)) return null;
    const { copies, captureDay } = photo;
    const described = describe(item);
    if (!(await store().keep({ ...described, captureDay, thumb: copies.thumb }, copies))) return photo;
    if (isRemoved(id)) {
      await store().forget(described.id);
      return null;
    }
    kept.set(id, { key: described.id, captureDay, hasFile: true });
    onKept(id);
    return null;
  }

  return {
    /** One that the store gave back. */
    restore: ({ id, captureDay }: UnsentPhoto) => void kept.set(id, { key: id, captureDay, hasFile: false }),

    /** At the start of each attempt, with everything it will send. */
    start(items: readonly Item[], how: Make) {
      make = how;
      ready = new Map();
      let before: Promise<unknown> = Promise.resolve();
      for (const item of items) {
        let taken = () => {};
        const isTaken = new Promise<void>((resolve) => (taken = resolve));
        const made = before.then(() => makeReady(item));
        // One in memory is waited for. One that cannot be used says so when it is asked for, and holds nobody up.
        before = made.then((photo) => (photo ? isTaken : undefined), () => undefined);
        ready.set(item.id, { made, taken });
      }
    },

    /** What is sent for a photograph, as soon as it is ready. */
    async take({ id, file }: Item): Promise<PreparedUpload> {
      const waiting = ready.get(id);
      try {
        const made = await waiting?.made;
        if (made) return made;
      } finally {
        waiting?.taken();
      }
      // Taken out while it was being made ready. The sending leaves it out, and its file is not opened again.
      if (isRemoved(id)) throw new UploadFailure("tryAgain", copy.upload.failed);
      const own = kept.get(id);
      const copies = own ? await store().copies(own.key) : null;
      if (own && copies) return { copies, captureDay: own.captureDay };
      kept.delete(id);
      if (own && !own.hasFile) throw new UploadFailure("cannotWork", copy.upload.copyGone);
      return make({ id, file });
    },

    /** It was sent, or taken out, or can never be added. Nothing of it stays on the device. */
    forget(id: string) {
      ready.get(id)?.taken();
      const own = kept.get(id);
      kept.delete(id);
      if (!own) return;
      const gone = store()
        .forget(own.key)
        .finally(() => leaving.delete(gone));
      leaving.add(gone);
    },

    /**
     * The device has let go of all that was forgotten. Until then an app that is closed would send them again next time. It waits no
     * longer than a sign-out does, for a device that does not answer.
     */
    forgotten: async (): Promise<void> => void (await withinSignOutWait(Promise.all(leaving), undefined)),
  };
}

export type UploadCopies = ReturnType<typeof createUploadCopies>;
