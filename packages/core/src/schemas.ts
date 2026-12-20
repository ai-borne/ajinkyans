import { z } from "zod";
import {
  CAPTURE_YEAR_MIN,
  JUNIOR_HOUSES,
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

const chooseFromList = { error: schemaMessages.chooseFromList };

const juniorValues = JUNIOR_HOUSES.map((house) => house.value) as [
  JuniorValue,
  ...JuniorValue[],
];
const seniorValues = SENIOR_HOUSES.map((house) => house.value) as [
  SeniorValue,
  ...SeniorValue[],
];
const photoHouseValues = PHOTO_HOUSES.map((house) => house.value) as [
  PhotoHouseValue,
  ...PhotoHouseValue[],
];
const occasionValues = OCCASIONS.map((occasion) => occasion.value) as [
  OccasionValue,
  ...OccasionValue[],
];

type JuniorValue = (typeof JUNIOR_HOUSES)[number]["value"];
type SeniorValue = (typeof SENIOR_HOUSES)[number]["value"];
type PhotoHouseValue = (typeof PHOTO_HOUSES)[number]["value"];
type OccasionValue = (typeof OCCASIONS)[number]["value"];

export const schoolNumberSchema = z
  .string()
  .trim()
  .regex(SCHOOL_NUMBER_PATTERN, schemaMessages.schoolNumber);

export const usernameSchema = z
  .string()
  .trim()
  .min(2, schemaMessages.usernameShort)
  .max(40, schemaMessages.usernameLong)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .'-]*$/, schemaMessages.usernameChars);

export function displayNameFromGoogle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = usernameSchema.safeParse(value.replace(/\s+/g, " "));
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
    city: z.string().trim().max(PROFILE_TEXT_MAX, schemaMessages.textTooLong(PROFILE_TEXT_MAX)).nullable(),
    profession: z.string().trim().max(PROFILE_TEXT_MAX, schemaMessages.textTooLong(PROFILE_TEXT_MAX)).nullable(),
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

export function createUploadFieldsSchema(now = new Date()) {
  const max = yearMax(now);
  return z.object({
    captureYear: captureYearField.max(max, schemaMessages.yearMax(max)).nullable(),
    batchYear: yearField(now).nullable(),
    house: z.enum(photoHouseValues, chooseFromList).nullable(),
    occasion: z.enum(occasionValues, chooseFromList).nullable(),
    occasionNote: z.string().trim().max(OCCASION_NOTE_MAX, schemaMessages.textTooLong(OCCASION_NOTE_MAX)).nullable(),
    schoolNumbers: z.array(schoolNumberSchema).max(MAX_TAGS_PER_PHOTO, schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO)),
  });
}

export const uploadFieldsSchema = createUploadFieldsSchema();
export type UploadFields = z.infer<typeof uploadFieldsSchema>;

// One random key per photograph, made by the phone and kept across retries. The server saves a key once per uploader.
export const uploadKeySchema = z.uuid();

// A photograph's id, as it appears in its members-only page address (/photo/<id>).
export const photoIdSchema = z.uuid();

// What a member may ask the server to share with family (Phase 11): a batch, by its pass-out year, and nothing else.
export const shareRequestSchema = z.strictObject({
  kind: z.literal("batch"),
  batchYear: z.number().int().min(YEAR_MIN).max(YEAR_MAX_ABSOLUTE),
});
export type ShareRequest = z.infer<typeof shareRequestSchema>;

// A page cursor for a batch family link's list (Phase 11): newest posted first, so the posted time and id, both or neither.
export const sharedCursorSchema = z
  .strictObject({
    createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), schemaMessages.cursor).nullable(),
    id: z.uuid().nullable(),
  })
  .refine((cursor) => (cursor.createdAt == null) === (cursor.id == null), schemaMessages.cursor);

export const glanceCursorSchema = z.strictObject({
  captureOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), schemaMessages.cursor).nullable(),
  id: z.uuid().nullable(),
});

export function emptyToNull(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseSchoolNumberList(value: string | null): string[] {
  if (!value) return [];
  const parts = value
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(parts)];
}
