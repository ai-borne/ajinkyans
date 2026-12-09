import { z } from "zod";
import {
  CAPTURE_YEAR_MIN,
  JUNIOR_HOUSES,
  MAX_TAGS_PER_PHOTO,
  OCCASION_NOTE_MAX,
  PHOTO_PAGE_MAX,
  OCCASIONS,
  PHOTO_HOUSES,
  SCHOOL_NUMBER_PATTERN,
  SENIOR_HOUSES,
  YEAR_MAX_ABSOLUTE,
  YEAR_MIN,
  yearMax,
} from "./constants";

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
  .regex(SCHOOL_NUMBER_PATTERN, "School number must be 1 to 6 digits");

export const usernameSchema = z
  .string()
  .trim()
  .min(2, "Username must be at least 2 characters")
  .max(40, "Username must be at most 40 characters")
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .'-]*$/, "Use letters, numbers, spaces, apostrophes, periods, or hyphens");

export function displayNameFromGoogle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = usernameSchema.safeParse(value.replace(/\s+/g, " "));
  return parsed.success ? parsed.data : null;
}

function yearField(now = new Date()) {
  const max = yearMax(now);
  return z
    .number({ invalid_type_error: "Enter a year" })
    .int()
    .min(YEAR_MIN, `Year must be ${YEAR_MIN} or later`)
    .max(Math.min(max, YEAR_MAX_ABSOLUTE), `Year must be ${max} or earlier`);
}

function profileObject(now = new Date()) {
  const year = yearField(now);
  return z.object({
    username: usernameSchema,
    schoolNumber: schoolNumberSchema,
    joiningYear: year.nullable(),
    passoutYear: year,
    juniorHouse: z.enum(juniorValues).nullable(),
    seniorHouse: z.enum(seniorValues).nullable(),
    girlsHostel: z.boolean(),
    city: z.string().trim().max(80).nullable(),
    profession: z.string().trim().max(80).nullable(),
  });
}

export function createProfileInputSchema(now = new Date()) {
  return profileObject(now).refine((value) => value.joiningYear == null || value.joiningYear <= value.passoutYear, {
    message: "Joining year must be on or before pass-out year",
    path: ["passoutYear"],
  });
}

export const profileInputSchema = createProfileInputSchema();
export type ProfileInput = z.infer<typeof profileInputSchema>;

export function createProfileUpdateSchema(now = new Date()) {
  return profileObject(now)
    .omit({ schoolNumber: true })
    .refine((value) => value.joiningYear == null || value.joiningYear <= value.passoutYear, {
      message: "Joining year must be on or before pass-out year",
      path: ["passoutYear"],
    });
}

export const profileUpdateSchema = createProfileUpdateSchema();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

const captureYearField = z
  .number()
  .int()
  .min(CAPTURE_YEAR_MIN)
  .max(YEAR_MAX_ABSOLUTE);

export function createUploadFieldsSchema(now = new Date()) {
  const max = yearMax(now);
  return z.object({
    captureYear: captureYearField.max(max).nullable(),
    batchYear: yearField(now).nullable(),
    house: z.enum(photoHouseValues).nullable(),
    occasion: z.enum(occasionValues).nullable(),
    occasionNote: z.string().trim().max(OCCASION_NOTE_MAX).nullable(),
    schoolNumbers: z.array(schoolNumberSchema).max(MAX_TAGS_PER_PHOTO),
  });
}

export const uploadFieldsSchema = createUploadFieldsSchema();
export type UploadFields = z.infer<typeof uploadFieldsSchema>;

export const glanceLinkSchema = z.object({}).strict();

export const glanceCursorSchema = z
  .object({
    captureOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "cursor").nullable(),
    id: z.string().uuid().nullable(),
  })
  .strict();

export const displayUrlsSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(PHOTO_PAGE_MAX),
  })
  .strict();
export type DisplayUrlsInput = z.infer<typeof displayUrlsSchema>;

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
