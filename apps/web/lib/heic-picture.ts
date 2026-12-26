import type libheif from "libheif-js/libheif-wasm/libheif.js";
import { usesDisplayP3 } from "@ajinkyans/core/heic";
import { HeicFailure, type HeicFailureReason } from "./heic-failure";

// What the worker does (lib/heic-worker.ts), with the decoder and the browser's bitmap handed in so it can be tested without a worker.

export type OpenDecoder = typeof libheif;
type Decoder = ReturnType<OpenDecoder>;

/** Both buffers are handed over, not copied. */
export type HeicAsk = { photo: ArrayBuffer; decoder: ArrayBuffer; maxPixels: number };
export type HeicAnswer = { kind: "ready" } | { kind: "picture"; bitmap: ImageBitmap } | { kind: "failed"; reason: HeicFailureReason };

/** Four bytes for each pixel, in rows. They are the decoder's own memory, so they are gone once the picture is made. */
export type HeicPixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number; colorSpace: PredefinedColorSpace };

const PIXEL_BYTES = 4;
type Plane = { data: Uint8Array<ArrayBuffer>; stride: number };

/** The rows without what the decoder may leave between them. */
function rows({ data, stride }: Plane, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const row = width * PIXEL_BYTES;
  if (stride === row) return new Uint8ClampedArray(data.buffer, data.byteOffset, row * height);
  const packed = new Uint8ClampedArray(row * height);
  for (let y = 0; y < height; y += 1) packed.set(data.subarray(y * stride, y * stride + row), y * row);
  return packed;
}

/** Opens the photograph and hands its pixels to `draw`, upright: the decoder turns them the way the file says. */
export async function readHeic<T>(decoder: Decoder, bytes: Uint8Array, maxPixels: number, draw: (pixels: HeicPixels) => Promise<T>): Promise<T> {
  const context = decoder.heif_context_alloc();
  // Given back last first.
  const giveBack = [() => decoder.heif_context_free(context)];
  try {
    const { code } = decoder.heif_context_read_from_memory(context, bytes);
    if (code !== decoder.heif_error_code.heif_error_Ok) throw new HeicFailure("unreadable");
    // Either of these is an error instead, with a code of its own, when there is none.
    const photo = decoder.heif_js_context_get_primary_image_handle(context);
    if (!photo || photo.code) throw new HeicFailure("unreadable");
    giveBack.unshift(() => decoder.heif_image_handle_release(photo));
    const [width, height] = [decoder.heif_image_handle_get_width(photo), decoder.heif_image_handle_get_height(photo)];
    if (width * height > maxPixels) throw new HeicFailure("tooLarge");
    const opened = decoder.heif_js_decode_image2(photo, decoder.heif_colorspace.heif_colorspace_RGB, decoder.heif_chroma.heif_chroma_interleaved_RGBA);
    if (!opened?.image) throw new HeicFailure("unreadable");
    giveBack.unshift(() => decoder.heif_image_release(opened.image));
    const plane = opened.channels[0] as (Plane & { width: number; height: number }) | undefined;
    // The size it promised is the size the bytes are read by, so it has to be the size it is.
    if (plane?.width !== width || plane.height !== height) throw new HeicFailure("unreadable");
    return await draw({ data: rows(plane, width, height), width, height, colorSpace: usesDisplayP3(bytes) ? "display-p3" : "srgb" });
  } finally {
    for (const back of giveBack) back();
  }
}

const quiet = () => undefined;

export async function answerHeic(ask: HeicAsk, open: OpenDecoder, toBitmap: (pixels: HeicPixels) => Promise<ImageBitmap>): Promise<HeicAnswer> {
  try {
    const decoder = open({ wasmBinary: ask.decoder, print: quiet, printErr: quiet });
    return { kind: "picture", bitmap: await readHeic(decoder, new Uint8Array(ask.photo), ask.maxPixels, toBitmap) };
  } catch (error) {
    return { kind: "failed", reason: error instanceof HeicFailure ? error.reason : "crashed" };
  }
}
