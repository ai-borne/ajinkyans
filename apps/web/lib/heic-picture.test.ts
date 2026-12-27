import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, it } from "node:test";
import type libheif from "libheif-js/libheif-wasm/libheif.js";
import { MAX_HEIC_PIXELS } from "@ajinkyans/core";
import { HeicFailure } from "./heic-failure.ts";
import { answerHeic, readHeic, type HeicPixels } from "./heic-picture.ts";

// The real decoder on real HEIC files (e2e/heic). Only the browser's bitmap is missing here; e2e/member-heic.spec.ts has that.
const load = createRequire(import.meta.url);
const open = load("libheif-js/libheif-wasm/libheif.js") as typeof libheif;
const wasm = readFileSync(load.resolve("libheif-js/libheif-wasm/libheif.wasm"));
const decoder = open({ wasmBinary: wasm });
const heic = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, "../e2e/heic", `${name}.heic`)));

type Seen = { width: number; height: number; colorSpace: string; at: (across: number, down: number) => number[] };
const see = (bytes: Uint8Array, maxPixels = MAX_HEIC_PIXELS): Promise<Seen> =>
  readHeic(decoder, bytes, maxPixels, async ({ data, width, height, colorSpace }: HeicPixels) => {
    const kept = data.slice();
    const at = (across: number, down: number) => [...kept.slice((Math.floor(down * height) * width + Math.floor(across * width)) * 4).slice(0, 4)];
    return { width, height, colorSpace, at };
  });
const near = (pixel: number[], wanted: number[]) => pixel.every((part, index) => Math.abs(part - wanted[index]!) <= 3);
const failsWith = (reason: string) => (error: unknown) => error instanceof HeicFailure && error.reason === reason;

describe("reading a HEIC with the app's own decoder", () => {
  it("turns the photograph the way it was held, once", async () => {
    const seen = await see(heic("turned"));
    assert.deepEqual([seen.width, seen.height], [64, 128]);
    const colours = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => seen.at(x!, y!));
    const [blue, red, yellow, green] = [[26, 26, 204, 255], [204, 26, 26, 255], [204, 204, 26, 255], [26, 179, 26, 255]];
    for (const [index, wanted] of [blue, red, yellow, green].entries()) assert.ok(near(colours[index]!, wanted!), `${index}: ${colours[index]}`);
  });

  it("puts one stored in tiles together, and says which colours its numbers mean", async () => {
    const seen = await see(heic("wide-colour"));
    assert.deepEqual([seen.width, seen.height, seen.colorSpace], [1200, 800, "display-p3"]);
    assert.equal((await see(heic("turned"))).colorSpace, "srgb");
  });

  it("refuses one with too many pixels before it unpacks a single one", async () => {
    let unpacked = 0;
    const watched = Object.assign(Object.create(decoder) as typeof decoder, { heif_js_decode_image2: () => void (unpacked += 1) });
    await assert.rejects(readHeic(watched, heic("turned"), 64 * 128 - 1, async () => null), failsWith("tooLarge"));
    assert.equal(unpacked, 0);
  });

  it("gives back the decoder's memory whether it worked or not", async () => {
    const before = decoder.HEAPU8.length as number;
    for (let turn = 0; turn < 60; turn += 1) {
      await see(heic("wide-colour"));
      await assert.rejects(readHeic(decoder, heic("wide-colour"), MAX_HEIC_PIXELS, async () => Promise.reject(new Error("no bitmap"))));
    }
    assert.equal(decoder.HEAPU8.length, before);
  });
});

describe("a HEIC that is broken, or made to do harm", () => {
  it("is refused when it is empty, cut short or no HEIC at all", async () => {
    const whole = heic("turned");
    for (const bytes of [new Uint8Array(0), new Uint8Array(400), whole.slice(0, 40), whole.slice(0, 900)]) {
      await assert.rejects(see(bytes), failsWith("unreadable"));
    }
  });

  it("only ever ends in a picture within the limit or in a refusal, whichever of its bytes are changed", async () => {
    const whole = heic("turned");
    let state = 7;
    const next = (below: number) => (state = (state * 1103515245 + 12345) % 2147483648) % below;
    let refused = 0;
    for (let turn = 0; turn < 300; turn += 1) {
      const bytes = whole.slice();
      for (let change = 0; change < 4; change += 1) bytes[next(bytes.length)] = next(256);
      // A new decoder for each, as in the app: what one photograph does to it cannot reach the next.
      const answer = await answerHeic({ photo: bytes.buffer, decoder: new Uint8Array(wasm).buffer, maxPixels: MAX_HEIC_PIXELS }, open, async (pixels) => {
        assert.ok(pixels.width * pixels.height <= MAX_HEIC_PIXELS);
        assert.equal(pixels.data.length, pixels.width * pixels.height * 4);
        return {} as ImageBitmap;
      });
      if (answer.kind === "failed") refused += 1;
    }
    assert.ok(refused > 20, `only ${refused} were refused, so the changes did not reach the decoder`);
  });
});

describe("what the worker answers", () => {
  const ask = (name: string) => ({ photo: heic(name).buffer as ArrayBuffer, decoder: new Uint8Array(wasm).buffer, maxPixels: MAX_HEIC_PIXELS });

  it("is the picture", async () => {
    const bitmap = {} as ImageBitmap;
    assert.deepEqual(await answerHeic(ask("turned"), open, async () => bitmap), { kind: "picture", bitmap });
  });

  it("is only one of our own words when it fails, never the decoder's, which could quote the file", async () => {
    const answer = await answerHeic({ ...ask("turned"), photo: new ArrayBuffer(30) }, open, async () => ({}) as ImageBitmap);
    assert.deepEqual(answer, { kind: "failed", reason: "unreadable" });
    const broken = await answerHeic(ask("turned"), open, async () => Promise.reject(new Error("IMG_2031.heic")));
    assert.deepEqual(broken, { kind: "failed", reason: "crashed" });
    const noDecoder = await answerHeic({ ...ask("turned"), decoder: new ArrayBuffer(8) }, open, async () => ({}) as ImageBitmap);
    assert.deepEqual(noDecoder, { kind: "failed", reason: "crashed" });
  });

  it("writes nothing to the console", async (t) => {
    const said = ["log", "warn", "error"].map((name) => t.mock.method(console, name as "log", () => undefined));
    await answerHeic({ ...ask("turned"), photo: heic("turned").slice(0, 900).buffer }, open, async () => ({}) as ImageBitmap);
    for (const spy of said) assert.equal(spy.mock.callCount(), 0);
  });
});
