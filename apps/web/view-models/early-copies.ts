import { EARLY_COPIES_MAX_BYTES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { didNotLoad } from "@/lib/heic-failure";
import { oneAtATime } from "@/lib/one-at-a-time";
import { UploadFailure } from "@/lib/upload-failure";
import { prepareUpload, sentBytes, type PrepareTools } from "./prepare-upload";

type Item = { id: string; file: File };
/** Opening a photograph, and reading its date. */
type Opening = Pick<PrepareTools, "resize" | "captureDay">;
/** What came of one so far. A failure is kept too: Post explains it without opening the file again. */
type Early = { begun: boolean; bytes: number; made?: ReturnType<Opening["resize"]>; day?: ReturnType<Opening["captureDay"]> };

/** Before Post nobody waits for a part of the app that did not arrive. Post asks for it again. */
export const notBeforePost = (): Promise<never> => Promise.reject(new UploadFailure("tryAgain", copy.upload.failed));

/** What was done early, unless it has to be done again. */
async function orAfresh<T>(early: Promise<T> | undefined, again: (error: unknown) => boolean, afresh: () => Promise<T>): Promise<T> {
  try {
    if (early) return await early;
  } catch (error) {
    if (!again(error)) throw error;
  }
  return afresh();
}

/**
 * Photographs that the phone cannot draw, made ready as soon as they are chosen, so that the member sees which is which before Post. One is
 * opened at a time, and the next is asked for only when that is done, so that others which are posted meanwhile do not wait behind them all.
 *
 * It holds them in memory and nowhere else. What is in lib/upload-store.ts is sent by itself at the next opening, so a photograph that was
 * never posted must not get there. It says nothing of what fails: Post does, once, in the way it always did (prepare-upload.ts).
 */
export function createEarlyCopies({ resize, captureDay, show, maxBytes = EARLY_COPIES_MAX_BYTES }: Opening & { show: (id: string, thumb: Blob) => void; maxBytes?: number }) {
  const early = new Map<string, Early>();
  const heldBytes = () => [...early.values()].reduce((total, { bytes }) => total + bytes, 0);

  const makeReady = oneAtATime(async ({ id, file, own }: Item & { own: Early }) => {
    // It went while it waited.
    if (early.get(id) !== own) return;
    own.begun = true;
    await prepareUpload(file, {
      resize: (chosen) => (own.made = resize(chosen)),
      captureDay: (chosen) => (own.day = captureDay(chosen)),
      ready: notBeforePost,
      report: () => undefined,
    }).catch(() => undefined);
    const made = await own.made?.catch(() => null);
    if (!made || early.get(id) !== own) return;
    const bytes = sentBytes(made);
    // Past the limit only its picture stays, and Post opens it again.
    if (heldBytes() + bytes > maxBytes) own.made = undefined;
    else own.bytes = bytes;
    show(id, made.copies.thumb);
  });

  return {
    /** The phone cannot draw this one. Told of it again, it does nothing. */
    prepare(item: Item) {
      if (early.has(item.id)) return;
      const own: Early = { begun: false, bytes: 0 };
      early.set(item.id, own);
      void makeReady({ ...item, own });
    },
    /** How Post opens a photograph: it takes what is here, or joins what is being done. For any other this is `by` itself. */
    opening(id: string, by: Opening): Opening {
      const own = early.get(id);
      if (!own) return by;
      return {
        resize: (file) => orAfresh(own.made, didNotLoad, () => by.resize(file)),
        captureDay: (file) => orAfresh(own.day, () => true, () => by.captureDay(file)),
      };
    },
    /** At Post, which makes the rest ready itself, in the order they are sent. */
    stopWaiting() {
      for (const [id, { begun }] of early) if (!begun) early.delete(id);
    },
    /** Lets go of one. If it is being opened, nothing comes of that. */
    forget: (id: string) => void early.delete(id),
    /** Lets go of all but these. */
    keepOnly(ids: readonly string[]) {
      for (const id of early.keys()) if (!ids.includes(id)) early.delete(id);
    },
    clear: () => early.clear(),
    heldBytes,
  };
}

export type EarlyCopies = ReturnType<typeof createEarlyCopies>;
