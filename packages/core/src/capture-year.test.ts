import { describe, expect, it } from "vitest";
import { captureYearFromExif, readCaptureYear } from "./capture-year";

const now = new Date("2026-06-01T00:00:00Z");

describe("capture year parsing", () => {
  it("reads a Date and an EXIF date string", () => {
    expect(captureYearFromExif(new Date("1998-06-21T10:00:00Z"), now)).toBe(1998);
    expect(captureYearFromExif("2010:05:01 12:00:00", now)).toBe(2010);
  });

  it("drops missing, ancient, and future dates", () => {
    expect(captureYearFromExif(undefined, now)).toBeNull();
    expect(captureYearFromExif("1899:01:01 00:00:00", now)).toBeNull();
    expect(captureYearFromExif("2028:01:01 00:00:00", now)).toBeNull();
  });

  it("returns null when a file has no EXIF date", async () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    expect(await readCaptureYear(jpeg.buffer, now)).toBeNull();
  });
});
