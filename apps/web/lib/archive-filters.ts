import { schoolNumberSchema } from "@ajinkyans/core";
import type { FeedCursor, PhotoFilters } from "@ajinkyans/core/client";

export function decadeOptions(now = new Date()): number[] {
  const end = Math.floor(now.getUTCFullYear() / 10) * 10;
  const values: number[] = [];
  for (let year = 1960; year <= end; year += 10) values.push(year);
  return values;
}

export function toPhotoFilters(input: {
  batch: string;
  decade: string;
  house: string;
  occasion: string;
  schoolNumber: string;
  cursor: FeedCursor | null;
}): PhotoFilters {
  return {
    batchYear: Number(input.batch) || null,
    decade: Number(input.decade) || null,
    house: (input.house || null) as PhotoFilters["house"],
    occasion: (input.occasion || null) as PhotoFilters["occasion"],
    schoolNumber: schoolNumberSchema.safeParse(input.schoolNumber).success ? input.schoolNumber : null,
    // Only the posted time and id go to the server, whatever else the cursor object carries.
    cursor: input.cursor ? { createdAt: input.cursor.createdAt, id: input.cursor.id } : null,
  };
}
