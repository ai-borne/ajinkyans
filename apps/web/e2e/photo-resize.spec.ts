import { join } from "node:path";
import type { Page } from "@playwright/test";
import { MASTER_MAX_EDGE, PHOTO_IMAGE_VARIANTS, checkPhotoCopies, outputSizes, type PhotoCopies } from "@ajinkyans/core";
import { build, type Rollup } from "vite";
import { quarterFile, readQuarters, samplePhotonImage, upright, withExifOrientation } from "../lib/image-fixtures.ts";
import { ORIENTATIONS } from "../lib/image-orientation.ts";
import { expect, test } from "./policy-reports.ts";

// The phone's side of an upload, in a real browser: the app's own resizer makes the copies, and the server's own check
// has to accept them. The unit tests stand in for the browser's picture work, so only this shows that the two agree.

const RESIZER = "resizer";
type ResizerWindow = { [RESIZER]: { resizePhoto: (file: Blob) => Promise<{ copies: PhotoCopies<Blob>; width: number; height: number } | null> } };

let script = "";
test.beforeAll(async () => {
  const lib = join(import.meta.dirname, "../lib");
  const built = (await build({
    configFile: false,
    logLevel: "error",
    build: { write: false, lib: { entry: join(lib, "photo-resizer.ts"), formats: ["iife"], name: RESIZER } },
  })) as Rollup.RollupOutput[];
  script = built[0]!.output[0].code;
});

type Made = { copies: PhotoCopies<Uint8Array>; width: number; height: number };

async function resizeInBrowser(page: Page, file: Uint8Array, type = "image/jpeg"): Promise<Made | null> {
  await page.addScriptTag({ content: script });
  const made = await page.evaluate(
    async ({ base64, type: fileType, names }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      // The bundle names itself on the page; see RESIZER.
      const { resizePhoto } = (globalThis as unknown as ResizerWindow).resizer;
      const result = await resizePhoto(new Blob([bytes], { type: fileType }));
      if (!result) return null;
      const text = (blob: Blob) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
          reader.readAsDataURL(blob);
        });
      const copies = await Promise.all(names.map(async (name) => [name, await text(result.copies[name])] as const));
      return { copies, width: result.width, height: result.height };
    },
    { base64: Buffer.from(file).toString("base64"), type, names: [...PHOTO_IMAGE_VARIANTS] },
  );
  if (!made) return null;
  const copies = Object.fromEntries(made.copies.map(([name, text]) => [name, new Uint8Array(Buffer.from(text, "base64"))]));
  return { copies: copies as PhotoCopies<Uint8Array>, width: made.width, height: made.height };
}

for (const orientation of ORIENTATIONS) {
  test(`turns a photograph with EXIF orientation ${orientation} upright in every copy, and sends no EXIF`, async ({ page }) => {
    const made = await resizeInBrowser(page, withExifOrientation(quarterFile(64, 32, "jpeg"), orientation));
    expect(made).not.toBeNull();
    const size = upright[orientation].turned ? { width: 32, height: 64 } : { width: 64, height: 32 };
    expect(checkPhotoCopies(made!.copies)).toMatchObject({ ok: true, ...size });
    for (const name of PHOTO_IMAGE_VARIANTS) {
      expect(readQuarters(made!.copies[name]), name).toEqual({ quarters: upright[orientation].quarters, ...size });
      expect(Buffer.from(made!.copies[name]).includes("Exif"), name).toBe(false);
    }
  });
}

for (const [name, width, height] of [
  ["a phone photograph", 4032, 3024],
  ["an upright one with odd sides", 1801, 2403],
  ["a long thin panorama", 9000, 1201],
] as const) {
  test(`makes copies the server accepts from ${name}`, async ({ page }) => {
    const image = samplePhotonImage({ width, height, seed: 3 });
    const file = image.get_bytes_jpeg(92);
    image.free();
    const made = await resizeInBrowser(page, file);
    expect(made).not.toBeNull();
    const checked = checkPhotoCopies(made!.copies);
    expect(checked).toMatchObject({ ok: true, width: made!.width, height: made!.height });
    expect(Math.max(made!.width, made!.height)).toBeLessThanOrEqual(MASTER_MAX_EDGE);
    const wanted = outputSizes(made!.width, made!.height);
    expect(readQuarters(made!.copies.thumb)).toMatchObject(wanted.thumb);
  });
}

test("makes JPEG copies from a WebP photograph", async ({ page }) => {
  const made = await resizeInBrowser(page, quarterFile(640, 480, "webp"), "image/webp");
  expect(checkPhotoCopies(made!.copies)).toMatchObject({ ok: true, width: 640, height: 480 });
});

test("fails on a file that is not a photograph, so it is never sent", async ({ page }) => {
  await expect(resizeInBrowser(page, new TextEncoder().encode("<svg onload='x'/>"))).rejects.toThrow();
});
