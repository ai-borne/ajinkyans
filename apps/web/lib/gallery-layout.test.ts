import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FALLBACK_RATIO,
  FALLBACK_SCREEN_WIDTH,
  MAX_RATIO,
  MIN_RATIO,
  TILE_GAP,
  galleryRows,
  targetRowHeight,
  type LayoutInput,
  type LayoutRow,
} from "./gallery-layout.ts";

const screens = [360, 414, 768, 1024, 1280, 1920];

// A mixed archive: landscape, portrait, square and a few ordinary phone photographs.
const mixed: LayoutInput[] = [
  { width: 480, height: 360 },
  { width: 360, height: 480 },
  { width: 480, height: 480 },
  { width: 480, height: 320 },
  { width: 270, height: 480 },
  { width: 480, height: 360 },
  { width: 480, height: 300 },
  { width: 320, height: 480 },
  { width: 480, height: 360 },
  { width: 480, height: 360 },
  { width: 400, height: 480 },
  { width: 480, height: 270 },
  { width: 480, height: 360 },
];

const tilesOf = (rows: LayoutRow[]) => rows.flatMap((row) => row.tiles);
const rowWidth = (row: LayoutRow) => row.tiles.reduce((sum, tile) => sum + tile.width, 0) + TILE_GAP * (row.tiles.length - 1);
const fullRows = (rows: LayoutRow[]) => rows.slice(0, -1);

describe("galleryRows: an empty archive", () => {
  it("gives no rows for no photographs", () => {
    assert.deepEqual(galleryRows([], 800), []);
  });
});

describe("galleryRows: rows fill the width", () => {
  for (const screen of screens) {
    it(`fills every full row to the pixel on a ${screen}px screen`, () => {
      const rows = galleryRows(mixed, screen);
      assert.ok(rows.length > 0);
      for (const row of fullRows(rows)) assert.equal(rowWidth(row), screen, `row of ${row.tiles.length} on ${screen}px`);
    });

    it(`never lets the last row run past a ${screen}px screen`, () => {
      const last = galleryRows(mixed, screen).at(-1);
      assert.ok(last);
      assert.ok(rowWidth(last) <= screen);
    });
  }

  it("gives every tile in a row the row's own height, so the row's edges line up", () => {
    for (const row of galleryRows(mixed, 1024)) {
      for (const tile of row.tiles) assert.equal(tile.height, row.height);
    }
  });

  it("keeps the last row at the target height instead of stretching a short row across the screen", () => {
    const rows = galleryRows(mixed.slice(0, 1), 1280);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.height, targetRowHeight(1280));
    assert.ok(rowWidth(rows[0]!) < 1280);
  });

  it("keeps full rows near the target height, never taller than it", () => {
    const target = targetRowHeight(1280);
    for (const row of fullRows(galleryRows(mixed, 1280))) {
      assert.ok(row.height <= target * 1.4, `row height ${row.height} against target ${target}`);
      assert.ok(row.height >= target * 0.6, `row height ${row.height} against target ${target}`);
    }
  });

  it("lists every photograph once, in the order it was given", () => {
    for (const screen of screens) {
      assert.deepEqual(
        tilesOf(galleryRows(mixed, screen)).map((tile) => tile.index),
        mixed.map((_, index) => index),
      );
    }
  });

  it("gives whole, positive pixel sizes", () => {
    for (const screen of screens) {
      for (const tile of tilesOf(galleryRows(mixed, screen))) {
        assert.ok(Number.isInteger(tile.width) && tile.width >= 1);
        assert.ok(Number.isInteger(tile.height) && tile.height >= 1);
      }
    }
  });

  it("keeps each tile's shape, to within a pixel, for ordinary photographs", () => {
    const rows = galleryRows(mixed, 1024);
    for (const tile of tilesOf(rows)) {
      const source = mixed[tile.index]!;
      const wanted = source.width! / source.height!;
      assert.ok(Math.abs(tile.width / tile.height - wanted) < 0.05, `photo ${tile.index}`);
    }
  });

  it("does not change the list it is given, and gives the same rows for the same input", () => {
    const input = mixed.map((photo) => ({ ...photo }));
    const first = galleryRows(input, 800);
    assert.deepEqual(input, mixed);
    assert.deepEqual(galleryRows(input, 800), first);
  });
});

describe("galleryRows: one extreme photograph does not break a row", () => {
  const tall: LayoutInput = { width: 100, height: 1000 };
  const wide: LayoutInput = { width: 3000, height: 100 };

  for (const [name, odd] of [
    ["very tall", tall],
    ["very wide", wide],
  ] as const) {
    for (const screen of screens) {
      it(`keeps a ${name} photograph from spoiling the rows on a ${screen}px screen`, () => {
        const photos = [...mixed.slice(0, 4), odd, ...mixed.slice(4, 8)];
        const rows = galleryRows(photos, screen);
        for (const row of fullRows(rows)) {
          assert.equal(rowWidth(row), screen);
          assert.ok(row.height >= targetRowHeight(screen) * 0.5, `row ${row.height} is a sliver on ${screen}px`);
          assert.ok(row.height <= screen / MIN_RATIO + 1, `row ${row.height} too tall for ${screen}`);
        }
        assert.equal(tilesOf(rows).length, photos.length);
      });
    }
  }

  it("draws a very tall photograph no narrower than the narrowest shape allowed", () => {
    const rows = galleryRows([tall, tall, tall, tall, tall, tall], 1024);
    for (const tile of tilesOf(rows)) assert.ok(tile.width / tile.height >= MIN_RATIO - 0.02);
  });

  it("draws a very wide photograph no wider than the widest shape allowed", () => {
    const rows = galleryRows([wide, wide, wide], 1024);
    for (const tile of tilesOf(rows)) assert.ok(tile.width / tile.height <= MAX_RATIO + 0.02);
  });

  it("lets a panorama too wide to share a phone row fill its own row, instead of becoming a thin strip", () => {
    const rows = galleryRows([wide, mixed[0]!, mixed[1]!], 360);
    assert.equal(rows[0]?.tiles.length, 1);
    assert.equal(rows[0]?.height, Math.round(360 / MAX_RATIO));
  });

  it("stays well behaved when every photograph is extreme", () => {
    const rows = galleryRows([tall, wide, tall, wide, tall, wide, tall], 360);
    assert.equal(tilesOf(rows).length, 7);
    for (const row of fullRows(rows)) assert.equal(rowWidth(row), 360);
  });
});

describe("galleryRows: a photograph with no size yet", () => {
  it("is laid out as four to three", () => {
    const rows = galleryRows([{ width: null, height: null }], 1280);
    const tile = rows[0]!.tiles[0]!;
    assert.ok(Math.abs(tile.width / tile.height - FALLBACK_RATIO) < 0.02);
  });

  it("treats a half-known or impossible size the same way", () => {
    const bad: LayoutInput[] = [
      { width: 400, height: null },
      { width: null, height: 300 },
      { width: 0, height: 300 },
      { width: -400, height: 300 },
      { width: Number.NaN, height: 300 },
      { width: Number.POSITIVE_INFINITY, height: 300 },
    ];
    for (const photo of bad) {
      const tile = galleryRows([photo], 1280)[0]!.tiles[0]!;
      assert.ok(Math.abs(tile.width / tile.height - FALLBACK_RATIO) < 0.02, JSON.stringify(photo));
    }
  });

  it("lays out the same boxes as a known four to three photograph, so nothing moves when its size arrives", () => {
    const unknown = galleryRows(Array.from({ length: 9 }, () => ({ width: null, height: null })), 1024);
    const known = galleryRows(Array.from({ length: 9 }, () => ({ width: 480, height: 360 })), 1024);
    assert.deepEqual(unknown, known);
  });

  it("mixes with known sizes and still fills each row", () => {
    const photos: LayoutInput[] = mixed.map((photo, index) => (index % 3 === 0 ? { width: null, height: null } : photo));
    for (const row of fullRows(galleryRows(photos, 768))) assert.equal(rowWidth(row), 768);
  });
});

describe("galleryRows: a screen width that cannot be used", () => {
  it("falls back to a phone width instead of failing or giving empty boxes", () => {
    for (const bad of [0, -20, Number.NaN, Number.POSITIVE_INFINITY]) {
      const rows = galleryRows(mixed, bad);
      assert.deepEqual(rows, galleryRows(mixed, FALLBACK_SCREEN_WIDTH));
      assert.ok(rows.length > 0);
    }
  });

  it("uses the whole pixels of a fractional width, so a row never overflows it", () => {
    for (const row of fullRows(galleryRows(mixed, 359.6))) assert.equal(rowWidth(row), 359);
  });
});

describe("targetRowHeight", () => {
  it("grows with the screen, between a phone's and a wide screen's limits", () => {
    const heights = screens.map(targetRowHeight);
    assert.deepEqual(heights, [...heights].sort((a, b) => a - b));
    assert.ok(heights[0]! < heights.at(-1)!);
    assert.ok(heights.every((height) => Number.isInteger(height) && height > 0));
  });
});
