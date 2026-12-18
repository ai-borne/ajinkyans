// Works out the rows of a photograph gallery: every full row is as wide as the screen and every tile in a row has the
// same height, so the edges line up and each photograph keeps its own shape. It is pure: the same sizes and screen
// width always give the same rows, so the page can reserve every tile's box before a single picture has arrived.

// The gap between tiles, in pixels. The page draws its gap from this same number, so the two cannot drift apart.
export const TILE_GAP = 8;

// A photograph whose size is not known yet is laid out as four to three, the shape of most school photographs.
export const FALLBACK_RATIO = 4 / 3;

// A very tall or very wide photograph is laid out no narrower or wider than this, so it cannot turn a row into a sliver
// or a tower. It is still drawn whole inside its box.
export const MIN_RATIO = 1 / 2;
export const MAX_RATIO = 3;

// Used when the screen's width is not known yet.
export const FALLBACK_SCREEN_WIDTH = 360;

const MIN_TARGET = 140;
const MAX_TARGET = 260;
const TARGET_SHARE = 0.22;

export type LayoutInput = { width: number | null; height: number | null };
export type LayoutTile = { index: number; width: number; height: number };
export type LayoutRow = { height: number; tiles: LayoutTile[] };

/** The height a row aims for. A phone gets shorter rows than a wide screen, within limits. */
export function targetRowHeight(screenWidth: number): number {
  return Math.round(Math.min(MAX_TARGET, Math.max(MIN_TARGET, screenWidth * TARGET_SHARE)));
}

function usableWidth(screenWidth: number): number {
  return Number.isFinite(screenWidth) && screenWidth >= 1 ? Math.floor(screenWidth) : FALLBACK_SCREEN_WIDTH;
}

function isSize(value: number | null): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

function layoutRatio(photo: LayoutInput): number {
  const ratio = isSize(photo.width) && isSize(photo.height) ? photo.width / photo.height : FALLBACK_RATIO;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
}

// The height at which `count` tiles with these shapes exactly fill the width.
function fittedHeight(ratioSum: number, count: number, width: number): number {
  return Math.max(1, width - TILE_GAP * (count - 1)) / ratioSum;
}

// A full row: whole-pixel tiles that add up to the width exactly. The rounding left over goes to the widest tile.
function fullRow(ratios: readonly number[], first: number, width: number): LayoutRow {
  const ratioSum = ratios.reduce((sum, ratio) => sum + ratio, 0);
  const available = Math.max(ratios.length, width - TILE_GAP * (ratios.length - 1));
  const height = Math.max(1, Math.round(available / ratioSum));
  const widths = ratios.map((ratio) => Math.max(1, Math.round(ratio * height)));
  const widest = widths.indexOf(Math.max(...widths));
  widths[widest] = Math.max(1, (widths[widest] as number) + available - widths.reduce((sum, value) => sum + value, 0));
  return { height, tiles: widths.map((tileWidth, offset) => ({ index: first + offset, width: tileWidth, height })) };
}

// The last row, too short to fill the screen, keeps the target height rather than being stretched.
function shortRow(ratios: readonly number[], first: number, target: number): LayoutRow {
  return {
    height: target,
    tiles: ratios.map((ratio, offset) => ({ index: first + offset, width: Math.max(1, Math.round(ratio * target)), height: target })),
  };
}

// Where the row that starts at `start` ends (exclusive), or null when what is left is too short to fill a row.
function rowEnd(ratios: readonly number[], start: number, width: number, target: number): number | null {
  let sum = 0;
  for (let index = start; index < ratios.length; index += 1) {
    const before = sum;
    sum += ratios[index] as number;
    const count = index - start + 1;
    const height = fittedHeight(sum, count, width);
    if (height > target) continue;
    // The row is full. Keep this photograph in it only if that leaves the row closer to the target than leaving it out.
    if (count === 1) return index + 1;
    const without = fittedHeight(before, count - 1, width);
    return Math.abs(without - target) < Math.abs(height - target) ? index : index + 1;
  }
  return null;
}

/** Rows of even height for photographs of the given sizes on a screen of the given width, in the order given. */
export function galleryRows(photos: readonly LayoutInput[], screenWidth: number): LayoutRow[] {
  const width = usableWidth(screenWidth);
  const target = targetRowHeight(width);
  const ratios = photos.map(layoutRatio);
  const rows: LayoutRow[] = [];
  let start = 0;
  while (start < ratios.length) {
    const end = rowEnd(ratios, start, width, target);
    if (end == null) {
      rows.push(shortRow(ratios.slice(start), start, target));
      break;
    }
    rows.push(fullRow(ratios.slice(start, end), start, width));
    start = end;
  }
  return rows;
}
