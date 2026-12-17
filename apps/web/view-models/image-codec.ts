import { MAX_SHRINK_SOURCE_PIXELS } from "@ajinkyans/core";
import type { ShrinkAttempt } from "@/lib/shrink-plan";
import { shrinkToLimit } from "./shrink-image";

const WEBP = "image/webp";
const JPEG = "image/jpeg";

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Some browsers cannot write WebP and quietly hand back a PNG. Only a blob of the asked-for type counts.
async function encodeAs(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  const blob = await toBlob(canvas, type, quality);
  return blob && blob.type === type && blob.size > 0 ? blob : null;
}

function createEncoder(bitmap: ImageBitmap) {
  let webpWorks = true;
  return async (attempt: ShrinkAttempt): Promise<Blob | null> => {
    const canvas = document.createElement("canvas");
    canvas.width = attempt.width;
    canvas.height = attempt.height;
    try {
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, attempt.width, attempt.height);
      if (webpWorks) {
        const webp = await encodeAs(canvas, WEBP, attempt.quality);
        if (webp) return webp;
        webpWorks = false;
      }
      return await encodeAs(canvas, JPEG, attempt.quality);
    } finally {
      // Frees the picture's memory at once. Phones are slow to do this on their own.
      canvas.width = 0;
      canvas.height = 0;
    }
  };
}

// Reads a photograph with the browser's own decoder (this also converts HEIC where the browser supports it)
// and writes a WebP, or a JPEG, no larger than maxBytes. Throws when it cannot.
export async function shrinkImage(file: Blob, maxBytes: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > MAX_SHRINK_SOURCE_PIXELS) throw new Error("pixels");
    const shrunk = await shrinkToLimit({
      width: bitmap.width,
      height: bitmap.height,
      maxBytes,
      encode: createEncoder(bitmap),
    });
    if (!shrunk) throw new Error("encode");
    return shrunk;
  } finally {
    bitmap.close();
  }
}
