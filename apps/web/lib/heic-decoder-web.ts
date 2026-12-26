import { MAX_HEIC_PIXELS } from "@ajinkyans/core";
import type { HeicDecoder } from "./heic-decoder";
import { HeicFailure, type HeicFailureReason } from "./heic-failure";
import type { HeicAnswer, HeicAsk } from "./heic-picture";
import type { Timers } from "./timers";

/** How long the decoder may take to arrive, on a poor line too. */
export const HEIC_LOAD_MS = 120_000;
/** How long one photograph may take. An old phone needs some seconds for the biggest. */
export const HEIC_DECODE_MS = 60_000;

/** The part of a browser's Worker that is used, so a plain object can stand in for it. */
export type HeicWorker = {
  onmessage: ((event: MessageEvent<HeicAnswer>) => void) | null;
  onerror: (() => void) | null;
  postMessage: (ask: HeicAsk, handedOver: Transferable[]) => void;
  terminate: () => void;
};

export type HeicParts = { startWorker: () => HeicWorker; fetchDecoder: () => Promise<ArrayBuffer>; timers: Timers };

/** What a worker says: first that it is there, then the picture. Before the first, breaking down means that it never arrived. */
function listen(worker: HeicWorker) {
  let isThere = () => {};
  let neverCame = () => {};
  const ready = new Promise<void>((resolve, reject) => {
    isThere = resolve;
    neverCame = () => reject(new HeicFailure("notLoaded"));
  });
  const picture = new Promise<ImageBitmap>((resolve, reject) => {
    const fail = (reason: HeicFailureReason) => {
      neverCame();
      reject(new HeicFailure(reason));
    };
    worker.onmessage = ({ data }) => {
      if (data.kind === "ready") isThere();
      else if (data.kind === "picture") resolve(data.bitmap);
      else fail(data.reason);
    };
    worker.onerror = () => fail("crashed");
  });
  // Whoever is still waiting hears of a failure. Nobody may be.
  for (const promise of [ready, picture]) promise.catch(() => undefined);
  return { ready, picture };
}

/**
 * The website's way to open a HEIC. A photograph can be made to do harm, so the decoder runs in a worker with no way out (its policy is in
 * lib/content-policy.ts), is new for each photograph, and is ended with everything it held once it answers or its time is up.
 */
export function webHeicDecoder({ startWorker, fetchDecoder, timers }: HeicParts): HeicDecoder {
  async function within<T>(ms: number, reason: HeicFailureReason, work: Promise<T>): Promise<T> {
    let callOff = () => {};
    const late = new Promise<never>((_, reject) => (callOff = timers.after(ms, () => reject(new HeicFailure(reason)))));
    return Promise.race([work, late]).finally(callOff);
  }
  const notLoaded = () => {
    throw new HeicFailure("notLoaded");
  };
  const start = async () => startWorker();

  return async (file) => {
    const photo = await file.arrayBuffer();
    const worker = await start().catch(notLoaded);
    try {
      const said = listen(worker);
      const [decoder] = await within(HEIC_LOAD_MS, "notLoaded", Promise.all([fetchDecoder().catch(notLoaded), said.ready]));
      worker.postMessage({ photo, decoder, maxPixels: MAX_HEIC_PIXELS }, [photo, decoder]);
      const bitmap = await within(HEIC_DECODE_MS, "timedOut", said.picture);
      return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } finally {
      worker.terminate();
    }
  };
}
