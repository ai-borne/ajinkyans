import { copy } from "@/content/copy";

// When a photograph was taken, in words: "21 Jun 1998", or "1998" when only the year is known.
// The stored date is read as a calendar date, digit by digit, and never through Date, so no time zone can move it to
// the day before or after. Month names come from the content file, so every browser shows the same text.

export type CaptureWhen = { captureOn: string | null | undefined; captureYear?: number | null };

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysIn(month: number, year: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function dayInWords(value: string | null | undefined): string | null {
  const match = typeof value === "string" ? CALENDAR_DAY.exec(value) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysIn(month, year)) return null;
  return `${day} ${copy.dates.months[month - 1]} ${year}`;
}

function yearInWords(year: number | null | undefined): string | null {
  return typeof year === "number" && Number.isInteger(year) && year > 0 ? String(year) : null;
}

/** The date in words, or null when nothing usable is known, so a sentence can say "undated" its own way. */
export function captureDate(when: CaptureWhen): string | null {
  return dayInWords(when.captureOn) ?? yearInWords(when.captureYear);
}

/** The date in words, or "Undated". */
export function photoDate(when: CaptureWhen): string {
  return captureDate(when) ?? copy.dates.undated;
}
