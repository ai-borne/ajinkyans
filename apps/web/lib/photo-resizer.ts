import { HEIC_HEAD_BYTES, MAX_SHRINK_SOURCE_PIXELS, UPLOAD_COPY_TYPE, isHeicBytes, makePhotoCopies, type MadeCopies, type PictureTools, type Size } from "@ajinkyans/core";
import { deviceHeicDecoder, type HeicDecoder } from "./heic-decoder";
import { oneAtATime } from "./one-at-a-time";

/**
 * The one way the app turns a chosen photograph into the three files it sends. What sizes and qualities to make is
 * decided in packages/core (photo-resize); this is only the browser's picture work. An Android or iPhone app brings its
 * own version behind the same PhotoResizer shape, so nothing that uploads has to change.
 */

// Null when no copy could be made small enough. It throws when the photograph cannot be read at all.
export type PhotoResizer = (file: Blob) => Promise<MadeCopies<Blob> | null>;

export type OpenPicture = Size & { image: CanvasImageSource; close: () => void };

/** What the web version needs from the browser, handed in so it can be tested without one. */
export type ResizeEnvironment = {
  // The ways to open a photograph, best first. Each one turns it the way its EXIF says.
  openers: readonly ((file: Blob) => Promise<OpenPicture>)[];
  createCanvas: () => HTMLCanvasElement;
  // Has the page draw once more, and calls back as it does. See encodeJpeg.
  askForFrame: (drawn: () => void) => void;
};

const BEST_QUALITY = 100;

// Opens a photograph the first way that works. When none does, the last reason is thrown.
async function open(file: Blob, openers: ResizeEnvironment["openers"]): Promise<OpenPicture> {
  let reason: unknown = new Error("no way to open a photograph");
  for (const opener of openers) {
    try {
      return await opener(file);
    } catch (error) {
      reason = error;
    }
  }
  throw reason;
}

type Drawn = OpenPicture & { canvas?: HTMLCanvasElement };

function canvasTools({ createCanvas, askForFrame }: ResizeEnvironment): PictureTools<Drawn, Blob> {
  return {
    async resize(picture, size) {
      const canvas = createCanvas();
      canvas.width = size.width;
      canvas.height = size.height;
      // Frees the picture's memory at once. Phones are slow to do this on their own.
      const close = () => {
        canvas.width = 0;
        canvas.height = 0;
      };
      try {
        // A JPEG has no see-through layer, so the canvas is given none.
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("no canvas");
        context.imageSmoothingQuality = "high";
        context.drawImage(picture.image, 0, 0, size.width, size.height);
        return { ...size, image: canvas, canvas, close };
      } catch (error) {
        close();
        throw error;
      }
    },
    encodeJpeg({ canvas }, quality) {
      return new Promise((resolve) => {
        if (!canvas) return resolve(null);
        let written = false;
        const done = (blob: Blob | null) => {
          written = true;
          // A browser that cannot write a type quietly hands back a PNG. Only a JPEG counts.
          resolve(blob?.type === UPLOAD_COPY_TYPE ? blob : null);
        };
        canvas.toBlob(done, UPLOAD_COPY_TYPE, quality / BEST_QUALITY);
        // Chrome writes the file when the page is next idle, and after a click that closed a sheet over a still page it
        // waits a full second to call it idle, for every copy. Drawing a frame ends that wait, unless the frame comes too
        // soon, so the page goes on drawing until the file is there.
        const draw = () => {
          if (!written) askForFrame(draw);
        };
        draw();
      });
    },
    release: (picture) => picture.close(),
  };
}

export function webResizer(env: ResizeEnvironment): PhotoResizer {
  const tools = canvasTools(env);
  return async (file) => {
    const source: Drawn = await open(file, env.openers);
    try {
      if (source.width * source.height > MAX_SHRINK_SOURCE_PIXELS) return null;
      return await makePhotoCopies(source, tools);
    } finally {
      source.close();
    }
  };
}

/** The parts of the running browser that are used, so a plain object can stand in for them. */
export type BrowserParts = {
  createImageBitmap?: (file: Blob, options: ImageBitmapOptions) => Promise<ImageBitmap>;
  createImage: () => HTMLImageElement;
  createCanvas: () => HTMLCanvasElement;
  askForFrame: (drawn: () => void) => void;
  url: { createObjectURL: (file: Blob) => string; revokeObjectURL: (address: string) => void };
  decodeHeic: HeicDecoder;
};

export function browserResizeEnvironment(parts: BrowserParts): ResizeEnvironment {
  const { createImageBitmap: decode, url } = parts;
  const openBitmap = async (file: Blob): Promise<OpenPicture> => {
    const bitmap = await decode!(file, { imageOrientation: "from-image" });
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  };
  // Some browsers show a photograph (a HEIC, for one) in an image element that they cannot open the first way.
  const openElement = async (file: Blob): Promise<OpenPicture> => {
    const address = url.createObjectURL(file);
    try {
      const image = parts.createImage();
      image.src = address;
      await image.decode();
      return { image, width: image.naturalWidth, height: image.naturalHeight, close: () => url.revokeObjectURL(address) };
    } catch (error) {
      url.revokeObjectURL(address);
      throw error;
    }
  };
  // The last resort, for a browser that opens no HEIC itself: Chrome on Android and on Windows. The file's own bytes decide, so nothing
  // else fetches the decoder.
  const openHeic = async (file: Blob): Promise<OpenPicture> => {
    const head = new Uint8Array(await file.slice(0, HEIC_HEAD_BYTES).arrayBuffer());
    if (!isHeicBytes(head)) throw new Error("not a HEIC");
    return parts.decodeHeic(file);
  };
  return { openers: [...(decode ? [openBitmap] : []), openElement, openHeic], createCanvas: parts.createCanvas, askForFrame: parts.askForFrame };
}

/** The web version, for the browser it runs in. One photograph is open at a time: a big one takes most of a phone's memory. */
export const resizePhoto: PhotoResizer = oneAtATime((file: Blob) =>
  webResizer(
    browserResizeEnvironment({
      createImageBitmap: typeof createImageBitmap === "function" ? (source, options) => createImageBitmap(source, options) : undefined,
      createImage: () => new Image(),
      createCanvas: () => document.createElement("canvas"),
      askForFrame: (drawn) => void requestAnimationFrame(drawn),
      url: URL,
      decodeHeic: deviceHeicDecoder,
    }),
  )(file),
);
