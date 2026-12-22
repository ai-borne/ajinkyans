import { describe, expect, it } from "vitest";
import { MASTER_MAX_EDGE, MASTER_MAX_PIXELS, MAX_COPY_BYTES, MAX_UPLOAD_REQUEST_BYTES } from "./constants";
import { exif, frame, jpegOf, plainJpeg, scan, tables, end } from "./jpeg-fixtures";
import { checkPhotoCopies } from "./photo-copies";

const copies = (change: Partial<Record<"master" | "display" | "thumb", Uint8Array>> = {}) => ({
  master: plainJpeg(4000, 3000),
  display: plainJpeg(1600, 1200),
  thumb: plainJpeg(480, 360),
  ...change,
});

describe("checking the three copies a phone sends", () => {
  it("accepts copies whose sizes follow from the master, and reports the master's size", () => {
    const checked = checkPhotoCopies(copies());
    expect(checked).toMatchObject({ ok: true, width: 4000, height: 3000 });
  });

  it("accepts a small photograph sent at its own size three times", () => {
    const small = plainJpeg(320, 240);
    expect(checkPhotoCopies({ master: small, display: small, thumb: small })).toMatchObject({ ok: true, width: 320, height: 240 });
  });

  it("hands on the cleaned bytes of every copy, not the ones that were sent", () => {
    const tagged = jpegOf(exif, tables, frame(480, 360), scan, end);
    const checked = checkPhotoCopies(copies({ thumb: tagged }));
    expect(checked.ok && checked.copies.thumb).toEqual(jpegOf(tables, frame(480, 360), scan, end));
  });

  it("refuses a copy that is not a JPEG, whichever it is", () => {
    for (const name of ["master", "display", "thumb"] as const) {
      expect(checkPhotoCopies(copies({ [name]: new TextEncoder().encode("<svg/>") }))).toEqual({ ok: false, reason: "type" });
      expect(checkPhotoCopies(copies({ [name]: new Uint8Array(0) }))).toEqual({ ok: false, reason: "type" });
    }
  });

  it("refuses a copy over its own byte limit, before reading it", () => {
    for (const name of ["master", "display", "thumb"] as const) {
      expect(checkPhotoCopies(copies({ [name]: new Uint8Array(MAX_COPY_BYTES[name] + 1) }))).toEqual({ ok: false, reason: "bytes" });
    }
  });

  it("refuses a master with too long a side or too many pixels", () => {
    expect(checkPhotoCopies(copies({ master: plainJpeg(MASTER_MAX_EDGE + 1, 100) }))).toEqual({ ok: false, reason: "size" });
    expect(MASTER_MAX_EDGE * MASTER_MAX_EDGE).toBeGreaterThan(MASTER_MAX_PIXELS);
    expect(checkPhotoCopies(copies({ master: plainJpeg(MASTER_MAX_EDGE, MASTER_MAX_EDGE) }))).toEqual({ ok: false, reason: "size" });
  });

  it("refuses a small copy whose size does not follow from the master", () => {
    expect(checkPhotoCopies(copies({ display: plainJpeg(1600, 1201) }))).toEqual({ ok: false, reason: "size" });
    expect(checkPhotoCopies(copies({ thumb: plainJpeg(4000, 3000) }))).toEqual({ ok: false, reason: "size" });
    expect(checkPhotoCopies(copies({ thumb: plainJpeg(360, 480) }))).toEqual({ ok: false, reason: "size" });
  });

  it("keeps every copy inside what the photo check takes: 4 MB and 16 megapixels a picture", () => {
    for (const limit of Object.values(MAX_COPY_BYTES)) expect(limit).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(MASTER_MAX_PIXELS).toBeLessThanOrEqual(16_000_000);
    expect(MAX_UPLOAD_REQUEST_BYTES).toBeGreaterThan(MAX_COPY_BYTES.master + MAX_COPY_BYTES.display + MAX_COPY_BYTES.thumb);
  });
});
