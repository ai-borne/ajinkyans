/*! Holds libheif-js (libheif and libde265), LGPL-3.0, unchanged: https://github.com/catdad-experiments/libheif-js */
import libheif from "libheif-js/libheif-wasm/libheif.js";
import { answerHeic, type HeicAnswer, type HeicAsk, type HeicPixels } from "./heic-picture";

// The script of the worker that opens a HEIC (lib/heic-decoder-web.ts starts it). What the licence asks: docs/third-party.md.

const page = globalThis as unknown as { onmessage: (event: { data: HeicAsk }) => void; postMessage: (answer: HeicAnswer, handedOver?: Transferable[]) => void };

const toBitmap = ({ data, width, height, colorSpace }: HeicPixels) => createImageBitmap(new ImageData(data, width, height, { colorSpace }));

page.onmessage = async ({ data }) => {
  const answer = await answerHeic(data, libheif, toBitmap);
  page.postMessage(answer, answer.kind === "picture" ? [answer.bitmap] : []);
};
page.postMessage({ kind: "ready" });
