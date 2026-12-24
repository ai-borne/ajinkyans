import { z } from "zod";
import { CAPTURE_YEAR_MIN, SCHOOL_NUMBER_PATTERN, YEAR_MAX_ABSOLUTE, YEAR_MIN } from "./constants";
import { FEED_MINE, FEED_PARAMS, type FeedPageRequest } from "./feed-page";
import { photoVersion } from "./photo-image";
import { occasionValues, photoHouseValues } from "./schemas";

// The server's check of a request for a page of photographs. The page's size is not something that can be asked for: it is
// always PHOTO_PAGE_SIZE. Anything unknown, out of range or said twice refuses the whole request before the database is asked.
const YEARS_IN_A_DECADE = 10;
const year = (min: number) => z.string().regex(/^[0-9]{4}$/).transform(Number).pipe(z.number().min(min).max(YEAR_MAX_ABSOLUTE));

const feedRequestSchema = z
  .strictObject({
    [FEED_PARAMS.batchYear]: year(YEAR_MIN).optional(),
    [FEED_PARAMS.decade]: year(CAPTURE_YEAR_MIN).pipe(z.number().multipleOf(YEARS_IN_A_DECADE)).optional(),
    [FEED_PARAMS.house]: z.enum(photoHouseValues).optional(),
    [FEED_PARAMS.occasion]: z.enum(occasionValues).optional(),
    [FEED_PARAMS.schoolNumber]: z.string().regex(SCHOOL_NUMBER_PATTERN).optional(),
    [FEED_PARAMS.mine]: z.literal(FEED_MINE).optional(),
    // The database's own way of writing a time, which is what a photograph's version is read from as well.
    [FEED_PARAMS.createdAt]: z.string().refine((value) => photoVersion(value) !== null).optional(),
    [FEED_PARAMS.id]: z.uuid().optional(),
  })
  .refine((asked) => (asked.createdAt === undefined) === (asked.id === undefined));

export function readFeedRequest(params: URLSearchParams): Required<FeedPageRequest> | null {
  const names = [...params.keys()];
  if (new Set(names).size !== names.length) return null;
  const parsed = feedRequestSchema.safeParse(Object.fromEntries(params));
  if (!parsed.success) return null;
  const { batch, decade, house, occasion, schoolNumber, mine, createdAt, id } = parsed.data;
  return {
    batchYear: batch ?? null,
    decade: decade ?? null,
    house: house ?? null,
    occasion: occasion ?? null,
    schoolNumber: schoolNumber ?? null,
    cursor: createdAt && id ? { createdAt, id } : null,
    mine: mine !== undefined,
  };
}
