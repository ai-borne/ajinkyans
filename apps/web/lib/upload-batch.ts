import { YEAR_MIN, yearMax } from "@ajinkyans/core";

/** Same bounds as a batch address. A query value outside them is ignored. */
export function uploadBatchPrefill(raw: string | null | undefined, now = new Date()): number | null {
  const yearNumber = Number(raw);
  if (!Number.isInteger(yearNumber) || yearNumber < YEAR_MIN || yearNumber > yearMax(now)) return null;
  return yearNumber;
}
