import { z } from "zod";
import { CAPTURE_YEAR_MIN, SCHOOL_NUMBER_PATTERN, YEAR_MAX_ABSOLUTE, YEAR_MIN } from "./constants";
import { FEED_MINE, FEED_PARAMS, type FeedPageRequest } from "./feed-page";
import type { FeedCursor } from "./feed-query";
import { photoVersion } from "./photo-image";
import { occasionValues, photoHouseValues } from "./schemas";

// The server's check of a request for a page of posts, or for one post. The page's size is not something that can be asked for: it is
// always PHOTO_PAGE_SIZE. Anything unknown, out of range or said twice refuses the whole request before the database is asked.
const YEARS_IN_A_DECADE = 10;
const year = (min: number) => z.string().regex(/^[0-9]{4}$/).transform(Number).pipe(z.number().min(min).max(YEAR_MAX_ABSOLUTE));

// Where the page starts, and one post by itself: all that a family link's list can be asked for too.
const place = {
  // The database's own way of writing a time, which is what a photograph's version is read from as well.
  [FEED_PARAMS.createdAt]: z.string().refine((value) => photoVersion(value) !== null).optional(),
  [FEED_PARAMS.id]: z.uuid().optional(),
  [FEED_PARAMS.postId]: z.uuid().optional(),
};
type Place = { createdAt?: string | undefined; id?: string | undefined; post?: string | undefined };
const wholeCursor = (asked: Place) => (asked.createdAt === undefined) === (asked.id === undefined);
// One post is asked for alone: a filter or a place beside it would mean nothing.
const postAlone = (asked: Place) => asked.post === undefined || Object.values(asked).filter((value) => value !== undefined).length === 1;
const cursorOf = ({ createdAt, id }: Place): FeedCursor | null => (createdAt && id ? { createdAt, id } : null);

const sharedRequestSchema = z.strictObject(place).refine(wholeCursor).refine(postAlone);
const feedRequestSchema = z
  .strictObject({
    ...place,
    [FEED_PARAMS.batchYear]: year(YEAR_MIN).optional(),
    [FEED_PARAMS.decade]: year(CAPTURE_YEAR_MIN).pipe(z.number().multipleOf(YEARS_IN_A_DECADE)).optional(),
    [FEED_PARAMS.house]: z.enum(photoHouseValues).optional(),
    [FEED_PARAMS.occasion]: z.enum(occasionValues).optional(),
    [FEED_PARAMS.schoolNumber]: z.string().regex(SCHOOL_NUMBER_PATTERN).optional(),
    [FEED_PARAMS.mine]: z.literal(FEED_MINE).optional(),
  })
  .refine(wholeCursor)
  .refine(postAlone);

/** The address's parts, each said once, or null when one is said twice. */
function saidOnce(params: URLSearchParams): Record<string, string> | null {
  const names = [...params.keys()];
  return new Set(names).size === names.length ? Object.fromEntries(params) : null;
}

/** What a family visitor asked for. The batch is never in the address: the link they opened decides it. */
export function readSharedRequest(params: URLSearchParams): Required<Pick<FeedPageRequest, "cursor" | "postId">> | null {
  const parsed = sharedRequestSchema.safeParse(saidOnce(params));
  return parsed.success ? { cursor: cursorOf(parsed.data), postId: parsed.data.post ?? null } : null;
}

export function readFeedRequest(params: URLSearchParams): Required<FeedPageRequest> | null {
  const parsed = feedRequestSchema.safeParse(saidOnce(params));
  if (!parsed.success) return null;
  const { batch, decade, house, occasion, schoolNumber, mine, post } = parsed.data;
  return {
    batchYear: batch ?? null,
    decade: decade ?? null,
    house: house ?? null,
    occasion: occasion ?? null,
    schoolNumber: schoolNumber ?? null,
    cursor: cursorOf(parsed.data),
    mine: mine !== undefined,
    postId: post ?? null,
  };
}
