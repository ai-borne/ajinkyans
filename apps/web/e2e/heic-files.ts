import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { WORKERS_FOLDER } from "../lib/built-files.ts";

// The HEIC files beside make.swift, and what a test needs to see how a browser opens them.

export const heicFile = (name: "turned" | "wide-colour"): Buffer => readFileSync(join(import.meta.dirname, "heic", `${name}.heic`));
export const heicPhoto = (name: string, buffer: Buffer) => ({ name, mimeType: "image/heic", buffer });
/** A HEIC that says it is a JPEG. Its name tells `opensHeic` what it is; the app has only its bytes to go by. */
export const heicNamedJpg = (buffer: Buffer) => ({ name: "was-heic.jpg", mimeType: "image/jpeg", buffer });

/** What the page has asked for from the decoder's folder so far. */
export function decoderAsked(page: Page): string[] {
  const asked: string[] = [];
  page.context().on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith(`/${WORKERS_FOLDER}/`)) asked.push(pathname);
  });
  return asked;
}

/** How many times the page has opened a chosen photograph to make it ready: each time begins with the browser's own way. */
export const timesOpened = (page: Page): Promise<number> => page.evaluate(() => (globalThis as { timesOpened?: number }).timesOpened ?? 0);

/**
 * Whether the browser opens and draws a HEIC itself. Safari does and Chrome on Android does not, but the test browsers follow the computer
 * they run on, so a test says which of the two it means.
 */
export const opensHeic = (context: BrowserContext, itself: boolean): Promise<unknown> =>
  context.addInitScript((own) => {
    const HEIC = "image/heic";
    const isHeic = (source: Blob) => source.type === HEIC || /heic/.test((source as File).name ?? "");
    const counted = globalThis as { timesOpened?: number };
    const real = globalThis.createImageBitmap.bind(globalThis) as (source: ImageBitmapSource, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
    globalThis.createImageBitmap = (async (source: ImageBitmapSource, options?: ImageBitmapOptions) => {
      if (!(source instanceof Blob)) return real(source, options);
      counted.timesOpened = (counted.timesOpened ?? 0) + 1;
      if (!isHeic(source)) return real(source, options);
      if (!own) throw new DOMException("no such format", "InvalidStateError");
      const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 128 });
      canvas.getContext("2d")!.fillRect(0, 0, 64, 128);
      return real(canvas);
    }) as typeof createImageBitmap;
    // An address of one leads to a picture, or to nothing, so an image element can draw it or not, in the upload list or anywhere else.
    const drawn = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="128"/>'], { type: "image/svg+xml" });
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (source: Blob) => make(isHeic(source) ? (own ? drawn : new Blob([], { type: HEIC })) : source);
  }, itself);

/** What each tile of the upload list shows: the plain sign, or its picture's shape and the colour of its top left corner. */
export const tiles = (sheet: Locator) =>
  sheet.locator("ul.photo-row > li").evaluateAll((all) =>
    all.map((tile) => {
      const picture = tile.querySelector("img");
      if (!picture) return tile.querySelector("[data-no-preview]") ? "sign" : "nothing";
      if (!picture.naturalWidth) return "not drawn yet";
      const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
      context.drawImage(picture, 0, 0, picture.naturalWidth / 4, picture.naturalHeight / 4, 0, 0, 1, 1);
      const [red, , blue] = context.getImageData(0, 0, 1, 1).data;
      return `${picture.naturalWidth > picture.naturalHeight ? "wide" : "tall"} ${red! > blue! ? "red" : "blue"}`;
    }),
  );

/** Whatever the page would do by itself has begun by then. */
export const aWhile = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1000)));
