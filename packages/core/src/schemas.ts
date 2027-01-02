import { z } from "zod";
import { cleanText, textLength } from "./clean-text";
import {
  BOT_CHECK_TOKEN_MAX,
  CAPTURE_YEAR_MIN,
  JUNIOR_HOUSES,
  KEPT_PHOTOS_QUESTION,
  MAX_PHOTOS_PER_POST,
  MAX_TAGS_PER_PHOTO,
  OCCASION_NOTE_MAX,
  PROFILE_TEXT_MAX,
  OCCASIONS,
  PHOTO_HOUSES,
  SCHOOL_NUMBER_PATTERN,
  SENIOR_HOUSES,
  YEAR_MAX_ABSOLUTE,
  YEAR_MIN,
  yearMax,
} from "./constants";
import { schemaMessages } from "./schema-messages";

// The library speeds itself up by turning text into code, which the website's content policy never allows, so it is told not to try.
z.config({ jitless: true });

const chooseFromList = { error: schemaMessages.chooseFromList };

const juniorValues = JUNIOR_HOUSES.map((house) => house.value) as [
  JuniorValue,
  ...JuniorValue[],
];
const seniorValues = SENIOR_HOUSES.map((house) => house.value) as [
  SeniorValue,
  ...SeniorValue[],
];
export const photoHouseValues = PHOTO_HOUSES.map((house) => house.value) as [
  PhotoHouseValue,
  ...PhotoHouseValue[],
];
export const occasionValues = OCCASIONS.map((occasion) => occasion.value) as [
  OccasionValue,
  ...OccasionValue[],
];

type JuniorValue = (typeof JUNIOR_HOUSES)[number]["value"];
type SeniorValue = (typeof SENIOR_HOUSES)[number]["value"];
type PhotoHouseValue = (typeof PHOTO_HOUSES)[number]["value"];
type OccasionValue = (typeof OCCASIONS)[number]["value"];

/** What a member types in their own words. Tidied, then measured, as the database does (clean-text.ts). Nothing left of it is none. */
const freeText = (max: number) =>
  z
    .string()
    .transform(cleanText)
    .refine((text) => text === null || textLength(text) <= max, schemaMessages.textTooLong(max))
    .nullable();

export const schoolNumberSchema = z
  .string()
  .trim()
  .regex(SCHOOL_NUMBER_PATTERN, schemaMessages.schoolNumber);

/** Several spaces look like one on a screen, so a name is saved with one. The database does the same (20261230130000_one_space_in_names.sql). */
const oneSpace = (name: string) => name.replace(/ {2,}/g, " ");

export const usernameSchema = z
  .string()
  .trim()
  .overwrite(oneSpace)
  .min(2, schemaMessages.usernameShort)
  .max(40, schemaMessages.usernameLong)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .'-]*$/, schemaMessages.usernameChars);

/** The name Google or Apple gave, if it is one a member may have. Apple gives it at the first sign-in alone, or not at all. An email never passes. */
export function displayNameFromSignIn(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = usernameSchema.safeParse(value.replace(/\s/g, " "));
  return parsed.success ? parsed.data : null;
}

function yearField(now = new Date()) {
  const max = yearMax(now);
  return z
    .number({ error: schemaMessages.yearInvalid })
    .int(schemaMessages.yearWhole)
    .min(YEAR_MIN, schemaMessages.yearMin(YEAR_MIN))
    .max(Math.min(max, YEAR_MAX_ABSOLUTE), schemaMessages.yearMax(max));
}

function profileObject(now = new Date()) {
  const year = yearField(now);
  return z.object({
    username: usernameSchema,
    schoolNumber: schoolNumberSchema,
    joiningYear: year.nullable(),
    passoutYear: year,
    juniorHouse: z.enum(juniorValues, chooseFromList).nullable(),
    seniorHouse: z.enum(seniorValues, chooseFromList).nullable(),
    girlsHostel: z.boolean(),
    city: freeText(PROFILE_TEXT_MAX),
    profession: freeText(PROFILE_TEXT_MAX),
  });
}

export function createProfileInputSchema(now = new Date()) {
  return profileObject(now).refine((value) => value.joiningYear == null || value.joiningYear <= value.passoutYear, {
    message: schemaMessages.joiningAfterPassout,
    path: ["passoutYear"],
  });
}

export const profileInputSchema = createProfileInputSchema();
export type ProfileInput = z.infer<typeof profileInputSchema>;

export function createProfileUpdateSchema(now = new Date()) {
  return profileObject(now)
    .omit({ schoolNumber: true })
    .refine((value) => value.joiningYear == null || value.joiningYear <= value.passoutYear, {
      message: schemaMessages.joiningAfterPassout,
      path: ["passoutYear"],
    });
}

export const profileUpdateSchema = createProfileUpdateSchema();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

const captureYearField = z
  .number({ error: schemaMessages.yearInvalid })
  .int(schemaMessages.yearWhole)
  .min(CAPTURE_YEAR_MIN, schemaMessages.yearMin(CAPTURE_YEAR_MIN))
  .max(YEAR_MAX_ABSOLUTE, schemaMessages.yearMax(YEAR_MAX_ABSOLUTE));

/** The school numbers tagged in one photograph, whether they come with it or are added later. */
export const photoTagsSchema = z.array(schoolNumberSchema).max(MAX_TAGS_PER_PHOTO, schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO));

export function createUploadFieldsSchema(now = new Date()) {
  const max = yearMax(now);
  return z.object({
    captureYear: captureYearField.max(max, schemaMessages.yearMax(max)).nullable(),
    batchYear: yearField(now).nullable(),
    house: z.enum(photoHouseValues, chooseFromList).nullable(),
    occasion: z.enum(occasionValues, chooseFromList).nullable(),
    occasionNote: freeText(OCCASION_NOTE_MAX),
    schoolNumbers: photoTagsSchema,
  });
}

export const uploadFieldsSchema = createUploadFieldsSchema();
export type UploadFields = z.infer<typeof uploadFieldsSchema>;

// One random key per photograph, made by the phone and kept across retries. The server saves a key once per uploader.
export const uploadKeySchema = z.uuid();

// The proof that a person is there, as Cloudflare's check gives it. Whether it holds is Cloudflare's to say, and an empty one never does.
const botCheckToken = z.string().max(BOT_CHECK_TOKEN_MAX);

/** What is sent before anybody signs in. */
export const loginCheckSchema = z.strictObject({ action: z.literal("login"), token: botCheckToken });

/** What is sent once a member has passed the check that lets them go on adding photographs. Whose it is comes from the session alone. */
export const uploadCheckSchema = z.strictObject({ token: botCheckToken.min(1) });

// Which post a photograph goes in: the key the phone made for this upload, and the photograph's place in it (Phase 8b).
export const uploadPostSchema = z.object({
  postKey: z.uuid(),
  position: z.string().regex(/^[0-9]{1,2}$/).transform(Number).pipe(z.number().max(MAX_PHOTOS_PER_POST - 1)),
});
export type UploadPost = z.infer<typeof uploadPostSchema>;

// A photograph's id, as it appears in its members-only page address (/photo/<id>).
export const photoIdSchema = z.uuid();

/** What the vouch route is asked: whom for, and the proof that a person is there. */
export const vouchInputSchema = z.strictObject({ subjectId: z.uuid(), turnstileToken: botCheckToken });

// What a member may ask the server to share with family (Phase 11): a batch, by its pass-out year, and nothing else.
export const shareRequestSchema = z.strictObject({
  kind: z.literal("batch"),
  batchYear: z.number().int().min(YEAR_MIN).max(YEAR_MAX_ABSOLUTE),
});
export type ShareRequest = z.infer<typeof shareRequestSchema>;

export function emptyToNull(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** The school numbers to tag in a photograph: as they were typed into one box, or as a list. Which are real numbers is looked at after. */
export const addTagsSchema = z.strictObject({ schoolNumbers: z.union([z.string(), z.array(z.string())]) });

/** Which tag to take off. The photograph is in the address. */
export const removeTagSchema = z.strictObject({ tagId: z.uuid() });

/** The photographs a device keeps and asks about, one question's worth (kept-photos.ts). */
export const keptPhotosSchema = z.strictObject({ photoIds: z.array(photoIdSchema).min(1).max(KEPT_PHOTOS_QUESTION.ids) });

// How long the token is that carries a deletion on (apps/web/lib/account-delete-progress.ts), at most.
export const PROGRESS_TOKEN_MAX = 400;
/** What a member sends to delete their own account: first with a bot check, then with the token the server gave back. */
export const deleteAccountSchema = z.strictObject({
  schoolNumber: z.string(),
  turnstileToken: botCheckToken.optional(),
  progress: z.string().max(PROGRESS_TOKEN_MAX).optional(),
  withoutApple: z.literal(true).optional(),
});

/** What adding school numbers to a photograph did: the ones saved now, and the ones that were not added. */
export type TagResult = { saved: string[]; skipped: string[] };

export function parseSchoolNumberList(value: string | null): string[] {
  if (!value) return [];
  const parts = value
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(parts)];
}
