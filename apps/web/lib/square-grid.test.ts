import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GRID_COLUMNS, GRID_GAP, gridColumns, squareGrid } from "./square-grid.ts";

const rowWidth = (columns: number, side: number) => columns * side + GRID_GAP * (columns - 1);

describe("gridColumns: how many squares sit side by side", () => {
  it("puts three on a phone", () => {
    for (const width of [320, 360, 390, 430]) assert.equal(gridColumns(width), 3, String(width));
  });

  it("puts more on wider screens, at each breakpoint and never fewer as the screen grows", () => {
    for (const step of GRID_COLUMNS) assert.equal(gridColumns(step.minWidth), step.columns, String(step.minWidth));
    let before = 0;
    for (let width = 1; width <= 2000; width += 7) {
      const columns = gridColumns(width);
      assert.ok(columns >= before, `${width}px gave ${columns} after ${before}`);
      before = columns;
    }
    assert.ok(gridColumns(1280) > gridColumns(390));
  });

  it("keeps the breakpoints in rising order, starting from three columns on the narrowest screen", () => {
    assert.equal(GRID_COLUMNS[0]?.minWidth, 0);
    assert.equal(GRID_COLUMNS[0]?.columns, 3);
    for (let index = 1; index < GRID_COLUMNS.length; index += 1) {
      assert.ok(GRID_COLUMNS[index]!.minWidth > GRID_COLUMNS[index - 1]!.minWidth);
      assert.ok(GRID_COLUMNS[index]!.columns > GRID_COLUMNS[index - 1]!.columns);
    }
  });
});

describe("squareGrid: equal squares that fill the width", () => {
  it("makes the squares and the gaps add up to the width exactly", () => {
    for (const width of [320, 360, 390, 431, 768, 1024, 1120, 1439]) {
      const grid = squareGrid(30, width);
      assert.ok(Math.abs(rowWidth(grid.columns, grid.side) - width) < 1e-9, `${width}px`);
    }
  });

  it("uses a thin gap", () => {
    assert.ok(GRID_GAP > 0 && GRID_GAP <= 4);
  });

  it("gives no rows, and no square, for a width of zero or one that cannot be used", () => {
    for (const width of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const grid = squareGrid(5, width);
      assert.deepEqual(grid.rows, [], String(width));
      assert.equal(grid.side, 0, String(width));
    }
  });

  it("gives no rows for no photographs", () => {
    assert.deepEqual(squareGrid(0, 390).rows, []);
  });

  it("puts one photograph alone in the first square of the first row", () => {
    const grid = squareGrid(1, 390);
    assert.deepEqual(grid.rows, [[0]]);
    assert.equal(grid.columns, 3);
  });

  it("fills each row before the next, in the order given, and leaves the last row left-aligned", () => {
    assert.deepEqual(squareGrid(7, 390).rows, [[0, 1, 2], [3, 4, 5], [6]]);
    const wide = squareGrid(9, 1280);
    assert.deepEqual(wide.rows.flat(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(wide.rows.at(-1)?.[0], wide.columns * (wide.rows.length - 1));
  });

  it("always gives the same grid for the same count and width", () => {
    assert.deepEqual(squareGrid(11, 768), squareGrid(11, 768));
  });
});
