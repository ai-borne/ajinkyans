import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { WORKERS_FOLDER } from "../lib/built-files.ts";

// The HEIC files beside make.swift, and what a test needs to see how a browser opens them.

export const heicFile = (name: "turned" | "wide-colour"): Buffer => readFileSync(join(import.meta.dirname, "heic", `${name}.heic`));
export const heicPhoto = (name: string, buffer: Buffer) => ({ name, mimeType: "image/heic", buffer });

/** What the page has asked for from the decoder's folder so far. */
export function decoderAsked(page: Page): string[] {
  const asked: string[] = [];
  page.context().on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith(`/${WORKERS_FOLDER}/`)) asked.push(pathname);
  });
  return asked;
}

/**
 * Whether the browser opens a HEIC itself. Safari does and Chrome on Android does not, but the test browsers follow the computer they
 * run on, so a test says which of the two it means.
 */
export const opensHeic = (context: BrowserContext, itself: boolean): Promise<unknown> =>
  context.addInitScript((own) => {
    const HEIC = "image/heic";
    const real = globalThis.createImageBitmap.bind(globalThis) as (source: ImageBitmapSource, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
    globalThis.createImageBitmap = (async (source: ImageBitmapSource, options?: ImageBitmapOptions) => {
      if (!(source instanceof Blob) || source.type !== HEIC) return real(source, options);
      if (!own) throw new DOMException("no such format", "InvalidStateError");
      const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 128 });
      canvas.getContext("2d")!.fillRect(0, 0, 64, 128);
      return real(canvas);
    }) as typeof createImageBitmap;
    if (own) return;
    const blobs = new Map<string, string>();
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (source: Blob) => {
      const address = make(source);
      blobs.set(address, source.type);
      return address;
    };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return blobs.get(this.src) === HEIC ? Promise.reject(new DOMException("cannot decode", "EncodingError")) : decode.call(this);
    };
  }, itself);
