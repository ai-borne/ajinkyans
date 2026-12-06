import exifr from "exifr";
import { CAPTURE_YEAR_MIN, YEAR_MAX_ABSOLUTE, yearMax } from "./constants";

export function captureYearFromExif(value: unknown, now = new Date()): number | null {
  const max = Math.min(yearMax(now), YEAR_MAX_ABSOLUTE);
  let year: number | null = null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    year = value.getUTCFullYear();
  } else if (typeof value === "string") {
    const match = /^(\d{4})/.exec(value.trim());
    if (match) year = Number(match[1]);
  } else if (typeof value === "number" && Number.isInteger(value)) {
    year = value;
  }
  if (year == null || year < CAPTURE_YEAR_MIN || year > max) return null;
  return year;
}

export async function readCaptureYear(file: Blob | ArrayBuffer, now = new Date()): Promise<number | null> {
  try {
    const parsed = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "ModifyDate"] });
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    return (
      captureYearFromExif(record.DateTimeOriginal, now) ??
      captureYearFromExif(record.CreateDate, now) ??
      captureYearFromExif(record.ModifyDate, now)
    );
  } catch {
    return null;
  }
}
