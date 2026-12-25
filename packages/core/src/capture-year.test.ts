import { describe, expect, it } from "vitest";
import { captureFieldsFromExif, captureYearFromExif, loadDateReader, readCaptureDate, readCaptureDay, readCaptureYear } from "./capture-year";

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

describe("capture date", () => {
  it("turns an EXIF date into capture_on and capture_year and omits GPS", () => {
    const stamped = captureFieldsFromExif(
      {
        DateTimeOriginal: "1998:06:21 10:30:00",
        GPSLatitude: [17, 41, 0],
        GPSLongitude: [73, 59, 0],
        latitude: 17.68,
        longitude: 73.99,
      },
      now,
    );
    expect(stamped).toEqual({ capture_on: "1998-06-21", capture_year: 1998 });
    expect(Object.keys(stamped).sort()).toEqual(["capture_on", "capture_year"]);
  });

  it("keeps a missing date null", () => {
    expect(captureFieldsFromExif({ GPSLatitude: 17.6, longitude: 74 }, now)).toEqual({
      capture_on: null,
      capture_year: null,
    });
    expect(captureFieldsFromExif(null, now)).toEqual({ capture_on: null, capture_year: null });
  });

  it("reads an EXIF date from the file and does not return its GPS tags", async () => {
    const stamped = await readCaptureDate(jpegWithDateAndGps(), now);
    expect(stamped).toEqual({ capture_on: "1998-06-21", capture_year: 1998 });
    expect(Object.keys(stamped).sort()).toEqual(["capture_on", "capture_year"]);
  });

  it("returns a null date when the file has no EXIF", async () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    await expect(readCaptureDate(jpeg.buffer, now)).resolves.toEqual({
      capture_on: null,
      capture_year: null,
    });
  });
});

describe("the capture day a phone sends with its resized copies", () => {
  it("accepts a real day in range, with the year taken from it", () => {
    expect(readCaptureDay("1998-06-21", now)).toEqual({ capture_on: "1998-06-21", capture_year: 1998 });
  });

  it("treats anything else as not known, because a sender can write what it likes", () => {
    const none = { capture_on: null, capture_year: null };
    for (const value of ["", "1998-02-30", "1899-01-01", "2028-01-01", "1998-06-21T10:00", "1998:06:21", " 1998-06-21", "x".repeat(10_000), null, undefined, 1998, {}]) {
      expect(readCaptureDay(value, now)).toEqual(none);
    }
  });
});

describe("the reader itself", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  const none = { capture_on: null, capture_year: null };

  it("that does not load is an error, and never taken for a photograph with no date", async () => {
    const missing = async () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    await expect(readCaptureDate(jpegWithDateAndGps(), now, missing)).rejects.toThrow("Failed to fetch");
  });

  it("that loads and cannot make sense of a file gives no date", async () => {
    const puzzled = async () => ({ parse: async () => Promise.reject(new Error("Unknown file format")) });
    await expect(readCaptureDate(jpegWithDateAndGps(), now, puzzled)).resolves.toEqual(none);
    expect(typeof (await loadDateReader()).parse).toBe("function");
  });
});

function u16(value: number) {
  return [value & 255, (value >> 8) & 255];
}

function u32(value: number) {
  return [value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255];
}

function jpegWithDateAndGps(): Uint8Array {
  const date = [...Buffer.from("1998:06:21 10:30:00", "ascii"), 0];
  const exifIfd = 58;
  const gpsIfd = 102;
  const dateAt = 38;
  const latitudeAt = 78;
  const tiff = [
    0x49, 0x49, ...u16(42), ...u32(8),
    ...u16(2),
    ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfd),
    ...u16(0x8825), ...u16(4), ...u32(1), ...u32(gpsIfd),
    ...u32(0),
    ...date,
    ...u16(1),
    ...u16(0x9003), ...u16(2), ...u32(20), ...u32(dateAt),
    ...u32(0),
    0x4e, 0x00,
    ...u32(17), ...u32(1), ...u32(41), ...u32(1), ...u32(0), ...u32(1),
    ...u16(2),
    ...u16(1), ...u16(2), ...u32(2), 0x4e, 0x00, 0x00, 0x00,
    ...u16(2), ...u16(5), ...u32(3), ...u32(latitudeAt),
    ...u32(0),
  ];
  const body = [...Buffer.from("Exif\0\0", "ascii"), ...tiff];
  const size = body.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (size >> 8) & 255, size & 255, ...body, 0xff, 0xd9]);
}
