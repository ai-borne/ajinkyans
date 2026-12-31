export const SCHOOL_NUMBER_PATTERN = /^[0-9]{1,6}$/;

export const YEAR_MIN = 1961;
export const CAPTURE_YEAR_MIN = 1900;
export const YEAR_MAX_ABSOLUTE = 2100;

// What one member may do in a day, counted by the database under a lock: tag emails caused, tag emails received from everybody
// together, and vouches. A new member vouches only after VOUCH_WAIT_DAYS, an admin at once. The migration repeats all four;
// daily-limits.integration.test.ts and vouch-limits.integration.test.ts keep them in step.
export const DAILY_TAG_EMAIL_LIMIT = 20;
export const DAILY_TAG_EMAILS_RECEIVED = 5;
export const DAILY_VOUCH_LIMIT = 5;
export const VOUCH_WAIT_DAYS = 7;
// Words in a name that only an admin may have. The migration repeats them; names-apart.integration.test.ts keeps them in step.
export const RESERVED_NAME_WORDS = ["Ajinkyans", "Admin", "Founder", "Moderator", "Support"] as const;
// Where a tag notice's email stands. The notifications table allows exactly these; block-tag-email.test.ts checks the SQL.
// A notice for a member who has blocked the tagger is written as skipped, so no email ever goes for it.
export const TAG_EMAIL_STATUS = { pending: "pending", sent: "sent", skipped: "skipped", failed: "failed" } as const;
// The biggest original the phone will try to resize. Anything larger is refused before it is decoded.
export const MAX_SHRINK_SOURCE_BYTES = 100 * 1024 * 1024;
// A photograph with more pixels than this is refused before the phone draws it.
export const MAX_SHRINK_SOURCE_PIXELS = 150_000_000;
// The same for a HEIC that the app has to open itself, which takes several times the memory. An iPhone's biggest has 49 million.
export const MAX_HEIC_PIXELS = 64_000_000;
// The most bytes of copies held in memory for photographs that are chosen but not posted. Past it only their small pictures are kept.
// The copies of a 12-megapixel photograph come to 0.5 to 3.7 MB, so this is room for a whole post of ordinary ones, and still less than a
// phone needs for the moment to open one big HEIC.
export const EARLY_COPIES_MAX_BYTES = 64 * 1024 * 1024;
// The longest side of the stored master and display copies.
export const MASTER_MAX_EDGE = 4096;
export const DISPLAY_MAX_EDGE = 1600;
// The longest side of the small copy shown on archive tiles.
export const THUMB_MAX_EDGE = 480;
// The photo check (Workers AI) takes a picture of at most 16 megapixels, so a nearly square master is kept under that.
export const MASTER_MAX_PIXELS = 16_000_000;
// The display and thumbnail copies are JPEG at this quality, out of 100.
export const DERIVED_JPEG_QUALITY = 80;
// The master (the stored original, at most MASTER_MAX_EDGE on its longest side) is a JPEG at this much higher quality.
// Photographs saved before keep their lossless WebP master.
export const MASTER_JPEG_QUALITY = 92;
// The most bytes each copy may have. The phone lowers the quality, then the master's size, until a copy fits, and the
// server refuses one that does not. 4 MB is the most the photo check takes, and it looks at every copy.
export const MAX_COPY_BYTES = { master: 4 * 1024 * 1024, display: 1024 * 1024, thumb: 128 * 1024 } as const;
// The most bytes one upload request may have: the three copies, and room for its details and the form around them.
export const MAX_UPLOAD_REQUEST_BYTES = MAX_COPY_BYTES.master + MAX_COPY_BYTES.display + MAX_COPY_BYTES.thumb + 64 * 1024;
// The most bytes of JSON any request may carry. The longest one there is, a bot check with a few short fields, has under 3 KB.
export const JSON_BODY_MAX_BYTES = 16 * 1024;
// The form field the day a photograph was taken is sent in. The copies are sent under the names of PHOTO_IMAGE_VARIANTS.
export const CAPTURE_DAY_FIELD = "captureDay";
// Every copy is sent as this type, and nothing else is accepted.
export const UPLOAD_COPY_TYPE = "image/jpeg";
// What the phone tries, best first: the master's longest side, and the JPEG qualities at each size.
export const MASTER_EDGES = [MASTER_MAX_EDGE, 3200, 2400, DISPLAY_MAX_EDGE] as const;
export const MASTER_QUALITIES = [MASTER_JPEG_QUALITY, 87, 82, 72] as const;
export const DERIVED_QUALITIES = [DERIVED_JPEG_QUALITY, 70, 60] as const;
// A thumbnail is one of 24 or more on a screen, so it is made as light as this wherever the qualities below allow. It is an
// aim and not a limit: the lightest one is sent all the same, and the server's own limit stays MAX_COPY_BYTES.
export const THUMB_TARGET_BYTES = 50 * 1024;
export const THUMB_QUALITIES = [...DERIVED_QUALITIES, 50] as const;
export const MAX_TAGS_PER_PHOTO = 20;
export const OCCASION_NOTE_MAX = 160;
export const PROFILE_TEXT_MAX = 80;
// How much of a text is read at all when it is cleaned. Far more than any box takes, so only a text nobody typed meets it.
export const CLEAN_TEXT_READ_MAX = 10_000;
export const UPLOAD_BURST_LIMIT = 40;
export const UPLOAD_BURST_WINDOW_MINUTES = 10;
// How many photographs a member adds before they are asked to show that a person is there (Phase 17). Passing that check starts both
// counts again. The burst above is the harder rule: no check lifts it. The migration repeats all of these; upload-claims.integration.test.ts
// keeps them in step.
export const UPLOAD_HOUR_LIMIT = 100;
export const UPLOAD_DAY_LIMIT = 300;
// The longest token Cloudflare's check gives.
export const BOT_CHECK_TOKEN_MAX = 2048;
// How many a page of a list has: posts, since Phase 8b. The database gives no page of posts longer than this.
export const PHOTO_PAGE_SIZE = 24;
export const PHOTO_PAGE_MAX = 48;
// One upload is one post (Phase 8b). The migration repeats both numbers; posts-constants.test.ts keeps the two in step.
export const MAX_PHOTOS_PER_POST = 20;
// How many of its photographs a post brings with it in a list. The rest are asked for when the member goes on to them.
export const POST_FIRST_PHOTOS = 2;
// The kinds of notice the database writes into the bell. The SQL that writes each one is checked against these names.
export const NOTICE_KINDS = {
  tag: "photo_tag",
  like: "photo_like",
  // For admins only: a photograph's first open report, and reports holding it. Neither names the reporter.
  report: "photo_report",
  reportHold: "photo_report_hold",
} as const;
export type NoticeKind = (typeof NOTICE_KINDS)[keyof typeof NOTICE_KINDS];
// The Postgres error codes the app acts on: a unique rule refused a row, one of the database's own rate limits (upload
// bursts, daily reports) said "too many", the last admin tried to delete their account (Phase 14; the migration
// repeats the code, and account-deletion.integration.test.ts keeps the two in step), a post already holds all it may, and so
// does a photograph with its tags (Phase 15; photo-tag-limit.integration.test.ts keeps that one in step), and a name with a word
// that is kept for admins (names-apart.integration.test.ts).
export const DB_ERROR_CODES = { duplicate: "23505", tooMany: "P4290", lastAdmin: "P4030", postFull: "P4291", tagsFull: "P4292", uploadCheck: "P4293", nameReserved: "P4031", leaving: "P4032" } as const;
// Once a member has begun to delete their account, no photograph is added to it for this long after each round of the deletion. The migration
// repeats it; leaving.integration.test.ts keeps them in step.
export const LEAVING_MINUTES = 15;
/** The most photographs the server asks about at once, when it looks for those without a record. The migration repeats it; the same test looks. */
export const RECORD_LOOKUP_MAX = 1000;
// The ways to sign in, in the order they are shown (Phase 18). Each is the name Supabase knows it by.
export const SIGN_IN_PROVIDERS = ["google", "apple"] as const;
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number];
// How long a member's request to connect a second sign-in counts. The migration repeats both; sign-in-links.integration.test.ts
// keeps them in step.
export const SIGN_IN_LINK_MINUTES = 10;
// How long the files of a removed photograph stay in storage, unseen: a week after its own member removed it, so a mistake can be put
// right, and 180 days after an admin took it down (India's IT Rules, 2021, rule 3(1)(g)). ERASE_PHOTOS_PER_CALL is the most the database
// lists at once. The migration repeats all three; photo-erasure.integration.test.ts keeps them in step.
export const REMOVED_PHOTO_DAYS = 7;
export const TAKEN_DOWN_PHOTO_DAYS = 180;
export const ERASE_PHOTOS_PER_CALL = 500;
// Every photograph is copied to a second place, where each copy is locked for this long and then removed by Cloudflare.
export const PHOTO_COPY_DAYS = 30;
// The privacy page's promise: a photograph its member removed, or a deleted account's, has left the copies too by then. It holds the days
// above, one for the daily job and one for Cloudflare to clear away, with a day to spare (apps/web/lib/photo-vault.test.ts).
export const REMOVED_FOR_GOOD_DAYS = 40;
// How long a sign-out that could not be finished is remembered on the device, to be tried again. The privacy page says it.
export const UNFINISHED_SIGN_OUT_DAYS = 30;
/** How many of them one phone remembers side by side, when members sign out on it one after the other. */
export const UNFINISHED_SIGN_OUTS = 4;
// The record of what admins do (Phase 19b): what gets a line, and for how many days a line is kept. The migration repeats both;
// admin-actions.integration.test.ts keeps them in step.
export const ADMIN_ACTIONS = [
  "photo_released", "photo_removed", "post_removed", "report_kept", "report_removed", "admin_added", "vouching_on", "vouching_off", "tag_removed",
] as const;
export const ADMIN_RECORD_DAYS = 365;
// Pages of the lists that name other members, for one member in one hour: reported at the first number, refused past the second. The
// migration repeats both; reading-pace.integration.test.ts keeps them in step.
export const READING_PACE = { alert: 300, limit: 600 } as const;
/**
 * How a device asks which of the photographs it keeps the member may not see any more: this many at a time. Each question is a page of
 * the count above, and is refused past `pages`, so that asking never takes the lists away from a member. The migration repeats both;
 * kept-photos.integration.test.ts keeps them in step.
 */
export const KEPT_PHOTOS_QUESTION = { ids: 50, pages: 200 } as const;
/** How long the device waits for the answer. A phone that was put away meanwhile may never get it, and must be able to ask again. */
export const KEPT_PHOTOS_ANSWER_MS = 10 * 1000;
/** An app that was only put away asks again when it comes back, once the last clear answer is this old, or as many minutes as it took questions. */
export const KEPT_PHOTOS_AGAIN_MS = 15 * 60 * 1000;
export const KEPT_PHOTOS_REST_MS = 60 * 1000;
/**
 * A member who comes back to an open list: the app asks about every photograph the list has loaded, once the last such round is `allAgainMs`
 * old. Before that it asks only about those on the screen, and nothing `screenAgainMs` after an answer. It has `atOnce` questions in hand
 * and gets one back every `oneBackMs`. So somebody who switches between apps all day does not use up the pages of the hour, not with a
 * full phone and a list read again every minute either (open-list-check.test.ts counts it).
 */
export const LIST_QUESTIONS = { screenAgainMs: 20 * 1000, allAgainMs: 60 * 1000, atOnce: 20, oneBackMs: 2 * 60 * 1000 } as const;
/** Tags one member may take off photographs in one hour. The migration repeats it; remove-tags.integration.test.ts keeps them in step. */
export const TAG_REMOVALS_PER_HOUR = 100;
/** Photographs one person removed within an hour, from which it is reported. */
export const REMOVALS_ALERT = 30;
// Reports (Phase 8). The migration repeats each number; report-threshold.test.ts keeps the two in step.
// A photograph goes back to held once this many different members have an open report on it, until an admin looks.
export const REPORT_HOLD_THRESHOLD = 3;
export const REPORT_DAILY_LIMIT = 10;
export const REPORT_NOTE_MAX = 200;
export const REPORT_REASONS = ["not_from_school", "offensive", "privacy", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_RESOLUTIONS = ["keep", "remove"] as const;
export type ReportResolution = (typeof REPORT_RESOLUTIONS)[number];
// Share links (Phase 10): one photograph, a batch, the sharer's own photographs, or the whole archive. The share_kind
// enum repeats these; share-links.test.ts keeps the two in step.
export const SHARE_KINDS = ["photo", "batch", "member", "archive"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];
// Phase 11 (Sunil's decisions of 20 December 2026): only a batch can be shared now, each link ends this many hours after
// it is made, and one member may hold this many live links at once. The expiry migration repeats all three;
// share-link-store.test.ts keeps them in step.
export const SHAREABLE_KINDS = ["batch"] as const satisfies readonly ShareKind[];
export const SHARE_LINK_HOURS = 72;
export const SHARE_LINK_LIVE_LIMIT = 20;
// Wrong family link guesses allowed per hashed address in the window. Share links reuse the whole-archive link's limits.
export const FAMILY_GUESS_LIMIT = 8;
export const FAMILY_GUESS_WINDOW_MS = 10 * 60 * 1000;
// How long a list a member has just read is shown again without asking (the web app's memory of lists, and a phone app's).
export const LISTS_FRESH_MS = 60 * 1000;
// How long the server waits for a list's first page before it sends the screen without it and leaves the read to the phone.
export const FIRST_PHOTOS_TIMEOUT_MS = 2 * 1000;
// The home page says how many alumni have joined only from this many on. Below it nothing is said; from it, the real number.
export const PUBLIC_COUNTS_MIN_ALUMNI = 100;
// How long the landing page's public fact (the counts) is kept before it is asked for again, so a crowd of visitors costs the
// database one question every few minutes.
export const PUBLIC_FACTS_CACHE_SECONDS = 5 * 60;
export const PUBLIC_FACTS_CACHE_MS = PUBLIC_FACTS_CACHE_SECONDS * 1000;
// How long the landing page waits for it before it is drawn without it.
export const PUBLIC_FACTS_TIMEOUT_MS = 5 * 1000;

export const JUNIOR_HOUSES = [
  { value: "nehru", label: "Nehru" },
  { value: "shivaji", label: "Shivaji" },
] as const;

export const SENIOR_HOUSES = [
  { value: "karve", label: "Karve" },
  { value: "rana_pratap", label: "Rana Pratap" },
  { value: "tilak", label: "Tilak" },
  { value: "shastri", label: "Lal Bahadur Shastri" },
] as const;

export const PHOTO_HOUSES = [
  ...JUNIOR_HOUSES,
  ...SENIOR_HOUSES,
  { value: "savitribai_phule", label: "Savitribai Phule Girls' Hostel" },
] as const;

export const OCCASIONS = [
  { value: "passing_out", label: "Passing Out" },
  { value: "republic_day", label: "Republic Day" },
  { value: "independence_day", label: "Independence Day" },
  { value: "sports", label: "Sports" },
  { value: "ncc", label: "NCC" },
  { value: "founders_day", label: "Founders Day" },
  { value: "reunion", label: "Reunion" },
  { value: "mess", label: "Mess" },
  { value: "classroom", label: "Classroom" },
  { value: "trek", label: "Trek" },
  { value: "other", label: "Other" },
] as const;

export function yearMax(now = new Date()): number {
  return now.getUTCFullYear() + 1;
}

export function labelFor<T extends { value: string; label: string }>(
  options: readonly T[],
  value: string | null | undefined,
): string {
  if (!value) return "";
  return options.find((option) => option.value === value)?.label ?? value;
}
