import { describe, expect, it } from "vitest";
import {
  DERIVED_QUALITIES,
  DISPLAY_MAX_EDGE,
  MASTER_EDGES,
  MASTER_JPEG_QUALITY,
  MASTER_MAX_EDGE,
  MASTER_MAX_PIXELS,
  MASTER_QUALITIES,
  DERIVED_JPEG_QUALITY,
  MAX_COPY_BYTES,
  THUMB_QUALITIES,
  THUMB_TARGET_BYTES,
} from "./constants";
import { plainJpeg } from "./jpeg-fixtures";
import { checkPhotoCopies } from "./photo-copies";
import { makePhotoCopies, masterSizes, type PictureTools } from "./photo-resize";

type Picture = { name: string; width: number; height: number };
type File = { size: number; from: Picture; quality: number };

// Stands in for a phone's own picture code. `bytes` says how big an encoded file is, and may throw like a phone that has
// run out of memory. `open` holds the pictures not let go of yet.
function phone(bytes: (picture: Picture, quality: number) => number | null = () => 1000) {
  const open = new Set<Picture>();
  const encoded: File[] = [];
  let most = 0;
  let made = 0;
  const tools: PictureTools<Picture, File> = {
    resize: async (picture, size) => {
      const next = { name: `${picture.name}>${(made += 1)}`, ...size };
      open.add(next);
      most = Math.max(most, open.size);
      return next;
    },
    encodeJpeg: async (picture, quality) => {
      const size = bytes(picture, quality);
      if (size === null) return null;
      const file = { size, from: picture, quality };
      encoded.push(file);
      return file;
    },
    release: (picture) => void open.delete(picture),
  };
  return { tools, open, encoded, most: () => most };
}
const source = (width: number, height: number): Picture => ({ name: "source", width, height });

describe("the sizes tried for the master", () => {
  it("starts at the longest side a master may have, and steps down to the display size", () => {
    expect(masterSizes(8000, 4000).map((size) => size.width)).toEqual([...MASTER_EDGES]);
    expect(MASTER_EDGES[0]).toBe(MASTER_MAX_EDGE);
    expect(MASTER_EDGES.at(-1)).toBe(DISPLAY_MAX_EDGE);
  });

  it("never makes a photograph bigger than it is, and tries each size once", () => {
    expect(masterSizes(3000, 2000)).toEqual([
      { width: 3000, height: 2000 },
      { width: 2400, height: 1600 },
      { width: 1600, height: 1067 },
    ]);
    expect(masterSizes(1000, 800)).toEqual([{ width: 1000, height: 800 }]);
  });

  it("keeps a nearly square photograph under the pixel limit, in shape", () => {
    for (const [width, height] of [[8000, 8000], [4096, 4096], [6000, 5900]] as const) {
      const first = masterSizes(width, height)[0]!;
      expect(first.width * first.height).toBeLessThanOrEqual(MASTER_MAX_PIXELS);
      expect(first.width * first.height).toBeGreaterThan(MASTER_MAX_PIXELS * 0.99);
      expect(first.width / first.height).toBeCloseTo(width / height, 2);
    }
  });

  it("gives nothing for a picture with no usable size, and never a side below one pixel", () => {
    for (const [width, height] of [[0, 100], [100, -5], [Number.NaN, 100], [Number.POSITIVE_INFINITY, 100]] as const) {
      expect(masterSizes(width, height)).toEqual([]);
    }
    for (const size of masterSizes(20_000, 1)) expect(size.height).toBe(1);
  });

  it("starts each quality ladder at the quality the server used, best first", () => {
    expect(MASTER_QUALITIES[0]).toBe(MASTER_JPEG_QUALITY);
    expect(DERIVED_QUALITIES[0]).toBe(DERIVED_JPEG_QUALITY);
    expect(THUMB_QUALITIES[0]).toBe(DERIVED_JPEG_QUALITY);
    for (const ladder of [MASTER_QUALITIES, DERIVED_QUALITIES, THUMB_QUALITIES]) expect([...ladder]).toEqual([...ladder].sort((a, b) => b - a));
  });
});

describe("making the three copies on the phone", () => {
  it("makes the master, the display copy from it and the thumbnail from that, each at its best quality", async () => {
    const { tools, encoded } = phone();
    const made = await makePhotoCopies(source(8000, 6000), tools);
    expect(made?.copies.master).toMatchObject({ quality: MASTER_JPEG_QUALITY, from: { width: 4096, height: 3072 } });
    expect(made?.copies.display).toMatchObject({ quality: DERIVED_JPEG_QUALITY, from: { width: 1600, height: 1200 } });
    expect(made?.copies.thumb).toMatchObject({ quality: DERIVED_JPEG_QUALITY, from: { width: 480, height: 360 } });
    expect(made).toMatchObject({ width: 4096, height: 3072 });
    expect(encoded.map((file) => file.from.name)).toEqual(["source>1", "source>1>2", "source>1>2>3"]);
  });

  it("makes sizes the server accepts, whatever the shape", async () => {
    for (const [width, height] of [[4032, 3024], [3024, 4032], [6000, 5900], [5001, 3333], [12_000, 700], [333, 777], [4096, 4096]] as const) {
      const made = await makePhotoCopies(source(width, height), phone().tools);
      const sent = (name: "master" | "display" | "thumb") => plainJpeg(made!.copies[name].from.width, made!.copies[name].from.height);
      const checked = checkPhotoCopies({ master: sent("master"), display: sent("display"), thumb: sent("thumb") });
      expect(checked, `${width}x${height}`).toMatchObject({ ok: true, width: made!.width, height: made!.height });
    }
  });

  it("lowers the quality before the size when the master is over its limit", async () => {
    const heavy = phone((picture, quality) => (picture.width === 4096 && quality > MASTER_QUALITIES[1] ? MAX_COPY_BYTES.master + 1 : 1000));
    const made = await makePhotoCopies(source(8000, 6000), heavy.tools);
    expect(made?.copies.master).toMatchObject({ quality: MASTER_QUALITIES[1], from: { width: 4096 } });

    const heavier = phone((picture) => (picture.width === 4096 ? MAX_COPY_BYTES.master + 1 : 1000));
    const smaller = await makePhotoCopies(source(8000, 6000), heavier.tools);
    expect(smaller?.copies.master).toMatchObject({ quality: MASTER_JPEG_QUALITY, from: { width: MASTER_EDGES[1] } });
    expect(smaller?.width).toBe(MASTER_EDGES[1]);
  });

  it("accepts a file exactly at its limit", async () => {
    const made = await makePhotoCopies(source(4000, 3000), phone((picture) => (picture.width > 1600 ? MAX_COPY_BYTES.master : 1000)).tools);
    expect(made?.copies.master.quality).toBe(MASTER_JPEG_QUALITY);
  });

  it("tries a smaller size when the phone runs out of memory, or writes an empty file", async () => {
    const throwing = phone((picture) => {
      if (picture.width === 4096) throw new Error("canvas out of memory");
      return 1000;
    });
    expect((await makePhotoCopies(source(8000, 6000), throwing.tools))?.width).toBe(MASTER_EDGES[1]);
    const empty = phone((picture) => (picture.width === 4096 ? 0 : 1000));
    expect((await makePhotoCopies(source(8000, 6000), empty.tools))?.width).toBe(MASTER_EDGES[1]);
    expect(throwing.open.size + empty.open.size).toBe(0);
  });

  it("gives nothing when no copy fits, and when a small copy cannot be made", async () => {
    expect(await makePhotoCopies(source(8000, 6000), phone(() => MAX_COPY_BYTES.master + 1).tools)).toBeNull();
    const noThumb = phone((picture) => (picture.width === 480 ? null : 1000));
    expect(await makePhotoCopies(source(8000, 6000), noThumb.tools)).toBeNull();
    expect(noThumb.open.size).toBe(0);
  });

  it("lets go of every picture it made, never the one it was given, and holds only that one and its three copies at once", async () => {
    const { tools, open, most } = phone();
    const given = source(8000, 6000);
    open.add(given);
    await makePhotoCopies(given, tools);
    expect([...open]).toEqual([given]);
    expect(most()).toBe(4);
  });

  it("lowers a heavy thumbnail's quality until it is as light as a grid of them should be, and nothing else's", async () => {
    const byQuality = (picture: Picture, quality: number) => (picture.width === 480 ? quality * 1000 : 1000);
    const made = await makePhotoCopies(source(4000, 3000), phone(byQuality).tools);
    expect(THUMB_TARGET_BYTES).toBe(50 * 1024);
    expect(made?.copies.thumb.quality).toBe(THUMB_QUALITIES.find((quality) => quality * 1000 <= THUMB_TARGET_BYTES));
    expect(made?.copies.display.quality).toBe(DERIVED_JPEG_QUALITY);
    expect(made?.width).toBe(4000);
  });

  it("sends the lightest thumbnail it could make when none is that light, and never one the server refuses", async () => {
    const heavy = (bytes: number) => phone((picture, quality) => (picture.width === 480 ? bytes + quality : 1000));
    const made = await makePhotoCopies(source(4000, 3000), heavy(THUMB_TARGET_BYTES + 1).tools);
    expect(made?.copies.thumb.quality).toBe(THUMB_QUALITIES.at(-1));
    expect(made?.width).toBe(4000);
    expect(await makePhotoCopies(source(4000, 3000), heavy(MAX_COPY_BYTES.thumb).tools)).toBeNull();
  });
});
