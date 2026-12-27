import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { loadDateReader } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { fakeClock, settle } from "../screen-test/fake-line.ts";
import { captureDayOf } from "./capture-day.ts";
import { PART_RETRY_MS } from "./fetched-part.ts";
import { UploadFailure } from "./upload-failure.ts";

// The date reader opens a chosen file a piece at a time with the browser's FileReader, which Node does not have.
class PieceReader {
  result: ArrayBuffer | null = null;
  onload: (() => void) | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(piece: Blob) {
    void piece.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onload?.();
      this.onloadend?.();
    });
  }
}
const scope = globalThis as { FileReader?: unknown };
before(() => {
  scope.FileReader = PieceReader;
});
after(() => {
  delete scope.FileReader;
});

// A small TIFF, the block EXIF is made of, that holds one text tag: DateTimeOriginal (0x9003) in the EXIF folder.
function photographTaken(date: string): Blob {
  const ascii = [...new TextEncoder().encode(`${date}\0`)];
  const u16 = (n: number) => [n >> 8, n & 255];
  const u32 = (n: number) => [0, 0, n >> 8, n & 255];
  const tiff = [0x4d, 0x4d, 0, 0x2a, ...u32(8), ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0), ...u16(1), ...u16(0x9003), ...u16(2), ...u32(ascii.length), ...u32(44), ...u32(0), ...ascii];
  const block = [...new TextEncoder().encode("Exif\0\0"), ...tiff];
  return new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, ...u16(block.length + 2), ...block, 0xff, 0xd9])], { type: "image/jpeg" });
}

const online = { ready: async () => undefined };

describe("the day a photograph was taken, read on the phone", () => {
  it("reads it from the chosen file, before the resize drops the file's EXIF", async () => {
    assert.equal(await captureDayOf(photographTaken("1998:06:21 10:30:00"), online), "1998-06-21");
  });

  it("gives nothing for a file with no date, a date that cannot be right, or no photograph at all", async () => {
    assert.equal(await captureDayOf(photographTaken("1800:01:01 00:00:00"), online), null);
    assert.equal(await captureDayOf(new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])]), online), null);
    assert.equal(await captureDayOf(new Blob(["words"]), online), null);
  });
});

// The reader is a part of the app that is fetched when it is first needed. It can fail to arrive while the phone is online, and a
// photograph must not then be added as if it had no date.
describe("a date reader that does not arrive", () => {
  const taken = photographTaken("1998:06:21 10:30:00");
  function phone(failures: number, ready: () => Promise<void> = async () => undefined) {
    const clock = fakeClock();
    let asked = 0;
    const load = async () => {
      asked += 1;
      if (asked <= failures) throw new TypeError("Failed to fetch dynamically imported module");
      return loadDateReader();
    };
    return { clock, asked: () => asked, world: { load, ready, timers: clock.timers } };
  }

  it("is asked for again after a while, and the photograph keeps its date", async () => {
    const { clock, asked, world } = phone(PART_RETRY_MS.length);
    const day = captureDayOf(taken, world);
    for (const [before, ms] of PART_RETRY_MS.entries()) {
      await settle();
      assert.equal(asked(), before + 1);
      await clock.pass(ms);
    }
    assert.equal(await day, "1998-06-21");
  });

  it("and still does not, is told to the member as something to try again: never a missing date", async () => {
    const { clock, asked, world } = phone(Infinity);
    const failed = assert.rejects(captureDayOf(taken, world), (error: unknown) => {
      assert.ok(error instanceof UploadFailure);
      assert.deepEqual([error.kind, error.message], ["tryAgain", copy.upload.dateNotRead]);
      return true;
    });
    for (const ms of PART_RETRY_MS) await clock.pass(ms);
    await failed;
    assert.equal(asked(), PART_RETRY_MS.length + 1);
  });

  it("waits for the line when there is none, without using up its tries", async () => {
    let back = () => {};
    const line = new Promise<void>((resolve) => (back = resolve));
    const { clock, asked, world } = phone(1, () => line);
    const day = captureDayOf(taken, world);
    for (const ms of PART_RETRY_MS) await clock.pass(ms);
    assert.equal(asked(), 1);
    back();
    await settle();
    await clock.pass(PART_RETRY_MS[0]);
    assert.equal(await day, "1998-06-21");
  });
});
