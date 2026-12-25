import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DERIVED_JPEG_QUALITY, MASTER_JPEG_QUALITY, MAX_SHRINK_SOURCE_PIXELS } from "@ajinkyans/core";
import { browserResizeEnvironment, webResizer, type OpenPicture, type ResizeEnvironment } from "./photo-resizer.ts";

// Stands in for the browser. A canvas remembers what was drawn on it and how it was written. The real browser's own
// decoding, turning and encoding are checked in e2e/photo-resize.spec.ts.
type Write = { width: number; height: number; type: string; quality: number };

function browser(options: { type?: string; noContext?: boolean; size?: { width: number; height: number } } = {}) {
  const writes: Write[] = [];
  const contexts: unknown[] = [];
  const canvases: { width: number; height: number }[] = [];
  let closed = 0;
  let frames = 0;
  const picture: OpenPicture = {
    image: {} as CanvasImageSource,
    ...(options.size ?? { width: 4000, height: 3000 }),
    close: () => void (closed += 1),
  };
  const env: ResizeEnvironment = {
    openers: [async () => picture],
    askForFrame: () => void (frames += 1),
    createCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: (_kind: string, settings: unknown) => {
          contexts.push(settings);
          return options.noContext ? null : { imageSmoothingQuality: "low", drawImage: () => undefined };
        },
        toBlob(done: (blob: Blob | null) => void, type: string, quality: number) {
          writes.push({ width: canvas.width, height: canvas.height, type, quality });
          done(new Blob([new Uint8Array(100)], { type: options.type ?? type }));
        },
      };
      canvases.push(canvas);
      return canvas as unknown as HTMLCanvasElement;
    },
  };
  return { env, writes, contexts, canvases, picture, closed: () => closed, frames: () => frames };
}
const file = new Blob([new Uint8Array(3)], { type: "image/jpeg" });

describe("resizing a photograph in the browser", () => {
  it("writes all three copies as JPEG, at the shared sizes and qualities", async () => {
    const { env, writes } = browser();
    const made = await webResizer(env)(file);
    assert.deepEqual(writes, [
      { width: 4000, height: 3000, type: "image/jpeg", quality: MASTER_JPEG_QUALITY / 100 },
      { width: 1600, height: 1200, type: "image/jpeg", quality: DERIVED_JPEG_QUALITY / 100 },
      { width: 480, height: 360, type: "image/jpeg", quality: DERIVED_JPEG_QUALITY / 100 },
    ]);
    assert.deepEqual({ width: made?.width, height: made?.height }, { width: 4000, height: 3000 });
    for (const copy of Object.values(made!.copies)) assert.equal(copy.type, "image/jpeg");
  });

  it("asks for a frame for every copy, so a still page does not make the member wait a second for each", async () => {
    const { env, writes, frames } = browser();
    await webResizer(env)(file);
    assert.equal(frames(), writes.length);
  });

  it("draws on a canvas with no see-through layer, because a JPEG has none", async () => {
    const { env, contexts } = browser();
    await webResizer(env)(file);
    assert.ok(contexts.length > 0);
    for (const settings of contexts) assert.deepEqual(settings, { alpha: false });
  });

  it("frees every canvas and closes the photograph, whether it worked or not", async () => {
    for (const options of [{}, { noContext: true }, { type: "image/png" }]) {
      const { env, canvases, closed } = browser(options);
      await webResizer(env)(file);
      assert.ok(canvases.length > 0);
      assert.ok(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0));
      assert.equal(closed(), 1);
    }
  });

  it("gives nothing when the browser cannot draw, or hands back a file of another type", async () => {
    assert.equal(await webResizer(browser({ noContext: true }).env)(file), null);
    assert.equal(await webResizer(browser({ type: "image/png" }).env)(file), null);
  });

  it("does not draw a photograph with more pixels than the limit", async () => {
    const huge = browser({ size: { width: MAX_SHRINK_SOURCE_PIXELS, height: 2 } });
    assert.equal(await webResizer(huge.env)(file), null);
    assert.equal(huge.canvases.length, 0);
    assert.equal(huge.closed(), 1);
  });

  it("tries the second way to open a photograph when the first fails, and fails only when both do", async () => {
    const { env, picture } = browser();
    const refuse = async () => Promise.reject(new Error("decode"));
    assert.ok(await webResizer({ ...env, openers: [refuse, async () => picture] })(file));
    await assert.rejects(webResizer({ ...env, openers: [refuse, refuse] })(file), /decode/);
  });
});

describe("the browser's own ways to open a photograph", () => {
  const bitmap = { width: 30, height: 40, close: () => undefined };

  function page(options: { decode?: () => Promise<void>; bitmap?: boolean } = {}) {
    const asked: unknown[] = [];
    const revoked: string[] = [];
    const env = browserResizeEnvironment({
      createImageBitmap:
        options.bitmap === false
          ? undefined
          : async (_file, settings) => {
              asked.push(settings);
              return bitmap as unknown as ImageBitmap;
            },
      createImage: () => ({ src: "", naturalWidth: 30, naturalHeight: 40, decode: options.decode ?? (async () => undefined) }) as unknown as HTMLImageElement,
      createCanvas: () => ({}) as HTMLCanvasElement,
      askForFrame: () => undefined,
      url: { createObjectURL: () => "blob:one", revokeObjectURL: (address) => revoked.push(address) },
    });
    return { env, asked, revoked };
  }

  it("asks for the photograph the way up its EXIF says", async () => {
    const { env, asked } = page();
    const opened = await env.openers[0]!(file);
    assert.deepEqual(asked, [{ imageOrientation: "from-image" }]);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 30, height: 40 });
  });

  it("can open it with an image element where there is no createImageBitmap, and lets go of its address", async () => {
    const { env, revoked } = page({ bitmap: false });
    assert.equal(env.openers.length, 1);
    const opened = await env.openers[0]!(file);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 30, height: 40 });
    assert.deepEqual(revoked, []);
    opened.close();
    assert.deepEqual(revoked, ["blob:one"]);
  });

  it("lets go of the address when the image element cannot read the photograph", async () => {
    const { env, revoked } = page({ bitmap: false, decode: async () => Promise.reject(new Error("decode")) });
    await assert.rejects(env.openers[0]!(file), /decode/);
    assert.deepEqual(revoked, ["blob:one"]);
  });
});
