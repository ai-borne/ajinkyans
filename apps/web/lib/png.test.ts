import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deflateSync } from "node:zlib";
import { decodePng, distinctColours, pngSize } from "./png.ts";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

// Builds a real PNG from rows of pixels, using one filter per row so each filter is exercised.
function makePng(rows: number[][][], colourType: 2 | 6, filters: number[] = []): Buffer {
  const height = rows.length;
  const width = (rows[0] as number[][]).length;
  const channels = colourType === 6 ? 4 : 3;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = colourType;
  const raw: number[] = [];
  let previous: number[] = new Array(width * channels).fill(0);
  rows.forEach((row, y) => {
    const line = row.flat();
    const filter = filters[y] ?? 0;
    raw.push(filter);
    line.forEach((value, i) => {
      const left = i >= channels ? (line[i - channels] as number) : 0;
      const up = previous[i] as number;
      const upLeft = i >= channels ? (previous[i - channels] as number) : 0;
      const predictor =
        filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2) : filter === 4 ? paeth(left, up, upLeft) : 0;
      raw.push((value - predictor + 256) % 256);
    });
    previous = line;
  });
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.from(raw))), chunk("IEND", Buffer.alloc(0))]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

const RED = [107, 29, 42];
const CREAM = [251, 247, 240];
const BRASS = [132, 101, 42];

describe("pngSize", () => {
  it("reads the width and height a file claims", () => {
    assert.deepEqual(pngSize(makePng([[RED, CREAM, RED]], 2)), { width: 3, height: 1 });
  });

  it("refuses anything that is not a PNG", () => {
    assert.throws(() => pngSize(Buffer.from("<svg></svg>")), /not a PNG/);
    assert.throws(() => pngSize(Buffer.alloc(0)), /not a PNG/);
  });
});

describe("decodePng", () => {
  const rows = [
    [RED, CREAM, BRASS],
    [CREAM, BRASS, RED],
    [BRASS, RED, CREAM],
    [RED, RED, BRASS],
    [CREAM, CREAM, CREAM],
  ];

  it("gets back exactly the pixels that were put in, whichever filter each row used", () => {
    const decoded = decodePng(makePng(rows, 2, [0, 1, 2, 3, 4]));
    assert.equal(decoded.channels, 3);
    assert.deepEqual([...decoded.pixels], rows.flat(2));
  });

  it("reads a colour image with transparency", () => {
    const withAlpha = rows.map((row) => row.map((pixel) => [...pixel, 255]));
    const decoded = decodePng(makePng(withAlpha, 6, [4, 3, 2, 1, 0]));
    assert.equal(decoded.channels, 4);
    assert.deepEqual([...decoded.pixels], withAlpha.flat(2));
  });

  it("refuses an image it cannot read, instead of guessing", () => {
    const interlaced = makePng([[RED]], 2);
    interlaced[28] = 1;
    assert.throws(() => decodePng(interlaced), /interlaced/);
  });
});

describe("distinctColours", () => {
  it("is 1 for a blank image and counts each colour once", () => {
    assert.equal(distinctColours(decodePng(makePng([[RED, RED], [RED, RED]], 2))), 1);
    assert.equal(distinctColours(decodePng(makePng([[RED, CREAM], [BRASS, RED]], 2))), 3);
  });
});
