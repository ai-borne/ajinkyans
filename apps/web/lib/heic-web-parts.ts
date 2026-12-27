import decoderAddress from "libheif-js/libheif-wasm/libheif.wasm?url";
import { webHeicDecoder, type HeicWorker } from "./heic-decoder-web";
import { deviceTimers } from "./timers";

// The parts of the website's HEIC decoder that only a built page has: the worker's script and the decoder, both from this site.
async function fetchDecoder(): Promise<ArrayBuffer> {
  const response = await fetch(decoderAddress);
  if (!response.ok) throw new Error("no decoder");
  return response.arrayBuffer();
}

export const decodeHeic = webHeicDecoder({
  startWorker: () => new Worker(new URL("./heic-worker.ts", import.meta.url), { type: "module" }) as HeicWorker,
  fetchDecoder,
  timers: deviceTimers(),
});
