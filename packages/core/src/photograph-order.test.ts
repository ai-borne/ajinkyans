import { describe, expect, it } from "vitest";
import {
  comparePhotographs,
  cursorFromPhotograph,
  groupPhotographsByCaptureYear,
  isAfterPhotographCursor,
  type PhotographOrder,
} from "./photograph-order";

function photo(id: string, captureOn: string | null, createdAt: string): PhotographOrder {
  return { id, capture_on: captureOn, created_at: createdAt };
}

describe("comparePhotographs", () => {
  const earlierDay = photo("b", "1998-06-21", "2024-05-01T00:00:00Z");
  const sameDayEarlierUpload = photo("a", "1998-06-21", "2020-01-01T00:00:00Z");
  const laterDay = photo("c", "2001-03-03", "2019-01-01T00:00:00Z");
  const sameInstantLowerId = photo("d", "1999-01-01", "2022-02-02T00:00:00Z");
  const sameInstantHigherId = photo("e", "1999-01-01", "2022-02-02T00:00:00Z");
  const undatedEarlyUpload = photo("f", null, "2010-01-01T00:00:00Z");

  it("orders by capture date ascending, then upload time, with undated photographs last", () => {
    const ordered = [
      laterDay,
      undatedEarlyUpload,
      earlierDay,
      sameInstantHigherId,
      sameDayEarlierUpload,
      sameInstantLowerId,
    ].sort(comparePhotographs);
    expect(ordered.map((item) => item.id)).toEqual(["a", "b", "d", "e", "c", "f"]);
  });

  it("keeps a photograph that matches the cursor off the next page", () => {
    const cursor = cursorFromPhotograph(sameDayEarlierUpload);
    expect(cursor).toEqual({
      captureOn: "1998-06-21",
      createdAt: "2020-01-01T00:00:00Z",
      id: "a",
    });
    expect(isAfterPhotographCursor(sameDayEarlierUpload, sameDayEarlierUpload)).toBe(false);
    expect(isAfterPhotographCursor(earlierDay, sameDayEarlierUpload)).toBe(true);
    expect(isAfterPhotographCursor(laterDay, sameDayEarlierUpload)).toBe(true);
    expect(isAfterPhotographCursor(undatedEarlyUpload, sameDayEarlierUpload)).toBe(true);
    expect(isAfterPhotographCursor(sameDayEarlierUpload, undatedEarlyUpload)).toBe(false);
    expect(isAfterPhotographCursor(undatedEarlyUpload, undatedEarlyUpload)).toBe(false);
    expect(isAfterPhotographCursor(photo("g", null, "2011-01-01T00:00:00Z"), undatedEarlyUpload)).toBe(true);
  });
});

describe("capture year groups", () => {
  it("groups adjacent capture dates and leaves undated photographs in the last group", () => {
    const groups = groupPhotographsByCaptureYear([
      { capture_on: "1998-06-21" },
      { capture_on: "1998-12-01" },
      { capture_on: "2001-01-01" },
      { capture_on: null },
      { capture_on: null },
    ]);
    expect(groups.map((group) => [group.year, group.photos.length])).toEqual([
      [1998, 2],
      [2001, 1],
      [null, 2],
    ]);
  });
});
