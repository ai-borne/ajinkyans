import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DERIVED_JPEG_QUALITY, MASTER_JPEG_QUALITY, MAX_SHRINK_SOURCE_PIXELS } from "@ajinkyans/core";
import { browserResizeEnvironment, webResizer, type OpenPicture, type ResizeEnvironment } from "./photo-resizer.ts";

// Stands in for the browser. A canvas remembers what was drawn on it and how it was written. The real browser's own
// decoding, turning and encoding are checked in e2e/photo-resize.spec.ts.
type Write = { width: number; height: number; type: string; quality: number };

/** `framesToWrite` is how many times the page has to draw before a copy is written. */
function browser({ framesToWrite = 1, ...options }: { type?: string; noContext?: boolean; size?: { width: number; height: number }; framesToWrite?: number } = {}) {
  const writes: Write[] = [];
  const contexts: unknown[] = [];
  const canvases: { width: number; height: number }[] = [];
  let closed = 0;
  let frames = 0;
  let writing: { left: number; finish: () => void } | null = null;
  const picture: OpenPicture = {
    image: {} as CanvasImageSource,
    ...(options.size ?? { width: 4000, height: 3000 }),
    close: () => void (closed += 1),
  };
  const env: ResizeEnvironment = {
    openers: [async () => picture],
    askForFrame(drawn) {
      frames += 1;
      setImmediate(() => {
        if (writing && (writing.left -= 1) === 0) writing.finish();
        drawn();
      });
    },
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
          const finish = () => {
            writing = null;
            done(new Blob([new Uint8Array(100)], { type: options.type ?? type }));
          };
          writing = { left: framesToWrite, finish };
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

  it("has the page draw until each copy is written, and no longer, so a still page does not make the member wait", { timeout: 5_000 }, async () => {
    for (const framesToWrite of [1, 3]) {
      const { env, writes, frames } = browser({ framesToWrite });
      await webResizer(env)(file);
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(writes.length, 3);
      assert.equal(frames(), writes.length * framesToWrite);
    }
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

  function page(options: { decode?: () => Promise<void>; bitmap?: boolean; refuses?: boolean } = {}) {
    const asked: unknown[] = [];
    const decoded: Blob[] = [];
    const revoked: string[] = [];
    const env = browserResizeEnvironment({
      createImageBitmap:
        options.bitmap === false
          ? undefined
          : async (_file, settings) => {
              asked.push(settings);
              if (options.refuses) throw new Error("no such format");
              return bitmap as unknown as ImageBitmap;
            },
      createImage: () => ({ src: "", naturalWidth: 30, naturalHeight: 40, decode: options.decode ?? (async () => undefined) }) as unknown as HTMLImageElement,
      createCanvas: () => ({}) as HTMLCanvasElement,
      askForFrame: () => undefined,
      url: { createObjectURL: () => "blob:one", revokeObjectURL: (address) => revoked.push(address) },
      decodeHeic: async (chosen) => {
        decoded.push(chosen);
        return { image: bitmap as unknown as ImageBitmap, width: 64, height: 128, close: () => undefined };
      },
    });
    return { env, asked, revoked, decoded };
  }

  it("asks for the photograph the way up its EXIF says", async () => {
    const { env, asked } = page();
    const opened = await env.openers[0]!(file);
    assert.deepEqual(asked, [{ imageOrientation: "from-image" }]);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 30, height: 40 });
  });

  it("can open it with an image element where there is no createImageBitmap, and lets go of its address", async () => {
    const { env, revoked } = page({ bitmap: false });
    assert.equal(env.openers.length, 2, "the image element, and the app's own decoder after it");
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

  const openFirst = async (env: ResizeEnvironment, chosen: Blob) => {
    for (const [index, opener] of env.openers.entries()) {
      const opened = await opener(chosen).catch(() => null);
      if (opened) return { index, ...opened };
    }
    return null;
  };
  const heic = new Blob([Uint8Array.from([0, 0, 0, 16]), "ftypheic", new Uint8Array(8)], { type: "image/heic" });
  const cannotShow = async () => Promise.reject(new Error("cannot show"));

  it("leaves a HEIC to a browser that opens it, as Safari does, and never fetches the app's own decoder", async () => {
    for (const options of [{}, { refuses: true }]) {
      const { env, decoded } = page(options);
      assert.ok((await openFirst(env, heic))!.index < 2);
      assert.equal(decoded.length, 0);
    }
  });

  it("opens a HEIC with the app's own decoder when the browser cannot in either of its ways", async () => {
    const { env, decoded, revoked } = page({ refuses: true, decode: cannotShow });
    const opened = await openFirst(env, heic);
    assert.deepEqual([opened?.width, opened?.height], [64, 128]);
    assert.deepEqual(decoded, [heic]);
    assert.deepEqual(revoked, ["blob:one"]);
  });

  it("never fetches the decoder for a photograph of another kind, or for one that is a HEIC only in name", async () => {
    const { env, decoded } = page({ refuses: true, decode: cannotShow });
    for (const chosen of [file, new Blob(["made up"], { type: "image/heic" }), new Blob([])]) assert.equal(await openFirst(env, chosen), null);
    assert.equal(decoded.length, 0);
  });
});
