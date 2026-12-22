import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { captureDayOf } from "./capture-day.ts";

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

describe("the day a photograph was taken, read on the phone", () => {
  it("reads it from the chosen file, before the resize drops the file's EXIF", async () => {
    assert.equal(await captureDayOf(photographTaken("1998:06:21 10:30:00")), "1998-06-21");
  });

  it("gives nothing for a file with no date, a date that cannot be right, or no photograph at all", async () => {
    assert.equal(await captureDayOf(photographTaken("1800:01:01 00:00:00")), null);
    assert.equal(await captureDayOf(new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])])), null);
    assert.equal(await captureDayOf(new Blob(["words"])), null);
  });
});
