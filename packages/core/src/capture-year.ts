import exifr from "exifr";
import { CAPTURE_YEAR_MIN, YEAR_MAX_ABSOLUTE, yearMax } from "./constants";

const DATE_TAGS = ["DateTimeOriginal", "CreateDate", "ModifyDate"] as const;

export const captureParseOptions = {
  pick: [...DATE_TAGS],
  gps: false,
  xmp: false,
  icc: false,
  iptc: false,
  reviveValues: false,
};

export type CaptureStamp = {
  capture_on: string | null;
  capture_year: number | null;
};

function emptyCapture(): CaptureStamp {
  return { capture_on: null, capture_year: null };
}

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

function isoDay(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function calendarDay(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return isoDay(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value !== "string") return null;
  const match = /^(\d{4})[-:](\d{2})[-:](\d{2})/.exec(value.trim());
  if (!match) return null;
  return isoDay(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function captureFieldsFromExif(record: unknown, now = new Date()): CaptureStamp {
  if (!record || typeof record !== "object") return emptyCapture();
  const source = record as Record<string, unknown>;
  for (const key of DATE_TAGS) {
    const value = source[key];
    if (value == null) continue;
    const capture_on = calendarDay(value);
    const capture_year = captureYearFromExif(value, now);
    if (capture_on == null || capture_year == null || !capture_on.startsWith(`${capture_year}-`)) continue;
    return { capture_on, capture_year };
  }
  return emptyCapture();
}

type ExifSource = Blob | ArrayBuffer | Uint8Array;

export async function readCaptureYear(file: ExifSource, now = new Date()): Promise<number | null> {
  const stamped = await readCaptureDate(file, now);
  return stamped.capture_year;
}

export async function readCaptureDate(file: ExifSource, now = new Date()): Promise<CaptureStamp> {
  try {
    const parsed = await exifr.parse(file, captureParseOptions);
    return captureFieldsFromExif(parsed, now);
  } catch {
    return emptyCapture();
  }
}
