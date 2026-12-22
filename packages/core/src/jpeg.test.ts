import { describe, expect, it } from "vitest";
import { cleanJpeg } from "./jpeg";
import { comment, end, exif, frame, jfif, jpegOf, plainJpeg, scan, segment, tables } from "./jpeg-fixtures";

const holds = (bytes: Uint8Array, words: string) => new TextDecoder("latin1").decode(bytes).includes(words);

describe("reading a JPEG without decoding it", () => {
  it("reads the size from the frame header, for the baseline, extended and progressive kinds", () => {
    for (const marker of [0xc0, 0xc1, 0xc2]) {
      const read = cleanJpeg(jpegOf(tables, frame(4096, 3072, { marker }), scan, end));
      expect(read).toMatchObject({ width: 4096, height: 3072 });
    }
  });

  it("gives back a clean file unchanged", () => {
    const file = plainJpeg(640, 480);
    expect(cleanJpeg(file)?.bytes).toEqual(file);
  });

  it("allows a grey picture and several scans", () => {
    expect(cleanJpeg(jpegOf(tables, frame(8, 8, { parts: 1 }), scan, tables, scan, end))).not.toBeNull();
  });
});

describe("removing what a stored photograph must not carry", () => {
  it("drops EXIF (place, camera, a second turn), comments and other app blocks, and keeps the picture", () => {
    const dirty = jpegOf(jfif, exif, segment(0xe2, [1, 2, 3]), segment(0xed, [9]), comment, tables, frame(64, 32), scan, end);
    const read = cleanJpeg(dirty);
    expect(read?.bytes).toEqual(plainJpeg(64, 32));
    expect(holds(read!.bytes, "Exif")).toBe(false);
    expect(holds(read!.bytes, "GPS")).toBe(false);
  });

  it("drops anything hidden between two scans or after the end of the picture", () => {
    const hidden = new TextEncoder().encode("<script>alert(1)</script>");
    const file = jpegOf(jfif, tables, frame(64, 32), scan, segment(0xe5, [...hidden]), scan, end, [...hidden]);
    const read = cleanJpeg(file);
    expect(read?.bytes).toEqual(jpegOf(jfif, tables, frame(64, 32), scan, scan, end));
  });

  it("drops a JFIF block that carries a little picture of its own, which nobody would have checked", () => {
    const withThumb = segment(0xe0, [...new TextEncoder().encode("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 1, 1, 7, 7, 7]);
    expect(cleanJpeg(jpegOf(withThumb, tables, frame(64, 32), scan, end))?.bytes).toEqual(jpegOf(tables, frame(64, 32), scan, end));
  });

  it("keeps the short Adobe block, because it says how the colours are stored", () => {
    const adobe = segment(0xee, [...new TextEncoder().encode("Adobe"), 0, 100, 0, 0, 0, 0, 1]);
    const file = jpegOf(adobe, tables, frame(64, 32), scan, end);
    expect(cleanJpeg(file)?.bytes).toEqual(file);
  });
});

describe("refusing what is not a plain, whole JPEG", () => {
  const refused: Record<string, Uint8Array> = {
    "an empty file": new Uint8Array(0),
    "words": new TextEncoder().encode("not a photograph"),
    "an SVG": new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
    "a PNG": Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    "only the first bytes of a JPEG": Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]),
    "a JPEG that is cut off in its picture": jpegOf(tables, frame(64, 32), scan),
    "a JPEG with no frame": jpegOf(tables, scan, end),
    "a JPEG with no picture": jpegOf(tables, frame(64, 32), end),
    "a JPEG with two sizes": jpegOf(tables, frame(64, 32), frame(4096, 4096), scan, end),
    "a size of nothing": jpegOf(tables, frame(0, 32), scan, end),
    "a height given later": jpegOf(tables, frame(64, 0), scan, segment(0xdc, [0, 32]), end),
    "a changed height after the picture": jpegOf(tables, frame(64, 32), scan, segment(0xdc, [255, 255]), end),
    "a lossless frame": jpegOf(tables, frame(64, 32, { marker: 0xc3 }), scan, end),
    "twelve-bit colour": jpegOf(tables, frame(64, 32, { precision: 12 }), scan, end),
    "print (CMYK) colour": jpegOf(tables, frame(64, 32, { parts: 4 }), scan, end),
    "a block longer than the file": Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0xff, 0xff, 1]),
    "a block with an impossible length": Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 1, 0xff, 0xd9]),
    "bytes between blocks": jpegOf(tables, [0x41, 0x42], frame(64, 32), scan, end),
    "a frame header of the wrong length": jpegOf(tables, segment(0xc0, [8, 0, 32, 0, 64, 3]), scan, end),
    "hundreds of scans, which are slow to open": jpegOf(tables, frame(64, 32), ...Array.from({ length: 200 }, () => scan), end),
  };
  for (const [name, bytes] of Object.entries(refused)) {
    it(`refuses ${name}`, () => {
      expect(cleanJpeg(bytes)).toBeNull();
    });
  }

  it("goes through a file of the largest size quickly, even one made to be slow", () => {
    const body = new Uint8Array(4 * 1024 * 1024).fill(0xff);
    for (let at = 1; at < body.length; at += 2) body[at] = 0;
    const head = jpegOf(tables, frame(4000, 3000), segment(0xda, [1, 1, 0, 0, 63, 0]));
    const file = new Uint8Array(head.length + body.length + 2);
    file.set(head);
    file.set(body, head.length);
    file.set(end, head.length + body.length);
    const started = performance.now();
    expect(cleanJpeg(file)).toMatchObject({ width: 4000, height: 3000 });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
