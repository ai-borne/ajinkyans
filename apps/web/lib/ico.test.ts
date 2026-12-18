import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildIco } from "./ico.ts";
import { pngSize } from "./png.ts";

// The smallest buffer this app's PNG reader accepts as a PNG of the given size: the signature and the header.
function pngOf(size: number): Buffer {
  const file = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(file);
  file.writeUInt32BE(13, 8);
  file.write("IHDR", 12, "latin1");
  file.writeUInt32BE(size, 16);
  file.writeUInt32BE(size, 20);
  return file;
}

describe("buildIco", () => {
  const ico = buildIco([16, 32, 48].map((size) => ({ size, png: pngOf(size) })));

  it("starts with the icon-file header and says how many pictures it holds", () => {
    assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 3]);
  });

  it("lists each picture's size, and where its PNG starts and how long it is", () => {
    for (const [index, size] of [16, 32, 48].entries()) {
      const entry = 6 + index * 16;
      assert.equal(ico[entry], size);
      assert.equal(ico[entry + 1], size);
      assert.equal(ico.readUInt16LE(entry + 4), 1);
      assert.equal(ico.readUInt16LE(entry + 6), 32);
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      assert.deepEqual(pngSize(ico.subarray(offset, offset + length)), { width: size, height: size });
    }
  });

  it("refuses a picture whose real size is not the size it was given", () => {
    assert.throws(() => buildIco([{ size: 32, png: pngOf(16) }]), /32/);
  });

  it("refuses sizes an icon file cannot hold, and an empty list", () => {
    assert.throws(() => buildIco([]), /at least one/);
    assert.throws(() => buildIco([{ size: 300, png: pngOf(300) }]), /256/);
  });
});
