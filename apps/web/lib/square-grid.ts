// The photograph grid: equal squares, edge to edge, with a thin gap. It is pure: the same count and width always give
// the same grid, so every square's place is known before a single picture has arrived and nothing moves when it does.

// The gap between squares, in pixels. The grid draws its gap from this same number, so the two cannot drift apart.
export const GRID_GAP = 2;

// How many squares sit side by side, from the width the grid has. Three on a phone, more as the screen widens.
export const GRID_COLUMNS: readonly { minWidth: number; columns: number }[] = [
  { minWidth: 0, columns: 3 },
  { minWidth: 600, columns: 4 },
  { minWidth: 1024, columns: 5 },
];

export type SquareGrid = {
  columns: number;
  // Each square's side in pixels. The squares and the gaps between them add up to the width exactly.
  side: number;
  // The photographs' positions in the list, row by row, each row filled from the left.
  rows: number[][];
};

function usable(width: number): boolean {
  return Number.isFinite(width) && width > 0;
}

export function gridColumns(width: number): number {
  let columns = GRID_COLUMNS[0]!.columns;
  for (const step of GRID_COLUMNS) if (width >= step.minWidth) columns = step.columns;
  return columns;
}

export function squareGrid(count: number, width: number): SquareGrid {
  const columns = gridColumns(usable(width) ? width : 0);
  if (!usable(width) || count < 1) return { columns, side: 0, rows: [] };
  const side = (width - GRID_GAP * (columns - 1)) / columns;
  const rows: number[][] = [];
  for (let start = 0; start < count; start += columns) {
    rows.push(Array.from({ length: Math.min(columns, count - start) }, (_, offset) => start + offset));
  }
  return { columns, side, rows };
}
