import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CAPTURE_YEAR_MIN,
  MAX_TAGS_PER_PHOTO,
  OCCASION_NOTE_MAX,
  PHOTO_PAGE_MAX,
  PROFILE_TEXT_MAX,
  YEAR_MIN,
  yearMax,
} from "./constants";
import { schemaMessages } from "./schema-messages";
import {
  createProfileInputSchema,
  createProfileUpdateSchema,
  createUploadFieldsSchema,
  displayUrlsSchema,
  glanceCursorSchema,
  schoolNumberSchema,
  uploadKeySchema,
  usernameSchema,
} from "./schemas";

const now = new Date("2026-06-01T00:00:00Z");
const newest = yearMax(now);

function firstMessage(result: { success: boolean; error?: { issues: Array<{ message: string }> } }) {
  expect(result.success).toBe(false);
  return result.error?.issues[0]?.message;
}

describe("messages people see for a school number and a username", () => {
  it("trims a school number and explains a bad one", () => {
    expect(schoolNumberSchema.parse(" 42 ")).toBe("42");
    expect(firstMessage(schoolNumberSchema.safeParse("12A"))).toBe(schemaMessages.schoolNumber);
    expect(firstMessage(schoolNumberSchema.safeParse("1234567"))).toBe(schemaMessages.schoolNumber);
  });

  it("explains a username that is too short, too long, or uses other characters", () => {
    expect(firstMessage(usernameSchema.safeParse("A"))).toBe(schemaMessages.usernameShort);
    expect(firstMessage(usernameSchema.safeParse("a".repeat(41)))).toBe(schemaMessages.usernameLong);
    expect(firstMessage(usernameSchema.safeParse("Sunil@Pawar"))).toBe(schemaMessages.usernameChars);
    expect(usernameSchema.parse("  O'Neil-Jr. 2  ")).toBe("O'Neil-Jr. 2");
  });
});

describe("messages people see on the profile form", () => {
  const base = {
    username: "Ajinkya J",
    schoolNumber: "1204",
    joiningYear: 1990,
    passoutYear: 1996,
    juniorHouse: "shivaji",
    seniorHouse: "tilak",
    girlsHostel: false,
    city: "Pune",
    profession: null,
  };
  const create = createProfileInputSchema(now);

  it("asks for a year when the pass-out year is not a number", () => {
    for (const passoutYear of ["1996", Number.NaN, null]) {
      expect(firstMessage(create.safeParse({ ...base, passoutYear }))).toBe(schemaMessages.yearInvalid);
    }
  });

  it("asks for a whole year, and explains the lowest and highest year", () => {
    expect(firstMessage(create.safeParse({ ...base, passoutYear: 1996.5 }))).toBe(schemaMessages.yearWhole);
    expect(firstMessage(create.safeParse({ ...base, joiningYear: null, passoutYear: YEAR_MIN - 1 }))).toBe(
      schemaMessages.yearMin(YEAR_MIN),
    );
    expect(firstMessage(create.safeParse({ ...base, joiningYear: null, passoutYear: newest + 1 }))).toBe(
      schemaMessages.yearMax(newest),
    );
  });

  it("explains a joining year after the pass-out year and points at the pass-out year", () => {
    const result = create.safeParse({ ...base, joiningYear: 1998, passoutYear: 1996 });
    expect(firstMessage(result)).toBe(schemaMessages.joiningAfterPassout);
    expect(result.error?.issues[0]?.path).toEqual(["passoutYear"]);
  });

  it("explains a city or profession that is too long, and a house that is not on the list", () => {
    const long = "a".repeat(PROFILE_TEXT_MAX + 1);
    expect(firstMessage(create.safeParse({ ...base, city: long }))).toBe(schemaMessages.textTooLong(PROFILE_TEXT_MAX));
    expect(firstMessage(create.safeParse({ ...base, profession: long }))).toBe(
      schemaMessages.textTooLong(PROFILE_TEXT_MAX),
    );
    expect(create.parse({ ...base, city: "a".repeat(PROFILE_TEXT_MAX) }).city).toHaveLength(PROFILE_TEXT_MAX);
    expect(firstMessage(create.safeParse({ ...base, juniorHouse: "nehruu" }))).toBe(schemaMessages.chooseFromList);
    expect(firstMessage(create.safeParse({ ...base, seniorHouse: "nehru" }))).toBe(schemaMessages.chooseFromList);
  });

  it("lets a profile update leave out the school number and drops one that is sent", () => {
    const update = createProfileUpdateSchema(now);
    const { schoolNumber: _locked, ...withoutNumber } = base;
    expect(update.parse(withoutNumber)).not.toHaveProperty("schoolNumber");
    expect(update.parse({ ...withoutNumber, schoolNumber: "9999" })).not.toHaveProperty("schoolNumber");
    expect(firstMessage(update.safeParse({ ...withoutNumber, joiningYear: 1998 }))).toBe(
      schemaMessages.joiningAfterPassout,
    );
  });
});

describe("messages people see when adding a photograph", () => {
  const schema = createUploadFieldsSchema(now);
  const base = {
    captureYear: 1998,
    batchYear: 2002,
    house: "karve",
    occasion: "reunion",
    occasionNote: null,
    schoolNumbers: ["1204"],
  };

  it("explains a caption that is too long and too many tags", () => {
    expect(firstMessage(schema.safeParse({ ...base, occasionNote: "a".repeat(OCCASION_NOTE_MAX + 1) }))).toBe(
      schemaMessages.textTooLong(OCCASION_NOTE_MAX),
    );
    const tags = Array.from({ length: MAX_TAGS_PER_PHOTO + 1 }, (_, index) => String(1000 + index));
    expect(firstMessage(schema.safeParse({ ...base, schoolNumbers: tags }))).toBe(
      schemaMessages.tooManyTags(MAX_TAGS_PER_PHOTO),
    );
    expect(schema.parse({ ...base, schoolNumbers: tags.slice(0, MAX_TAGS_PER_PHOTO) }).schoolNumbers).toHaveLength(
      MAX_TAGS_PER_PHOTO,
    );
  });

  it("explains a photograph year that is not whole, too early, or too late, and still allows none", () => {
    expect(firstMessage(schema.safeParse({ ...base, captureYear: 1998.5 }))).toBe(schemaMessages.yearWhole);
    expect(firstMessage(schema.safeParse({ ...base, captureYear: CAPTURE_YEAR_MIN - 1 }))).toBe(
      schemaMessages.yearMin(CAPTURE_YEAR_MIN),
    );
    expect(firstMessage(schema.safeParse({ ...base, captureYear: newest + 1 }))).toBe(schemaMessages.yearMax(newest));
    expect(schema.parse({ ...base, captureYear: null, batchYear: null, house: null, occasion: null }).captureYear)
      .toBeNull();
  });

  it("explains a house or occasion that is not on the list", () => {
    expect(firstMessage(schema.safeParse({ ...base, house: "hogwarts" }))).toBe(schemaMessages.chooseFromList);
    expect(firstMessage(schema.safeParse({ ...base, occasion: "party" }))).toBe(schemaMessages.chooseFromList);
  });

  it("checks every school number in the list", () => {
    expect(firstMessage(schema.safeParse({ ...base, schoolNumbers: ["1204", "12A"] }))).toBe(
      schemaMessages.schoolNumber,
    );
  });
});

describe("what the request schemas accept and refuse", () => {
  it("accepts real photograph ids and refuses anything else, including extra fields", () => {
    const id = randomUUID();
    expect(displayUrlsSchema.parse({ ids: [id] }).ids).toEqual([id]);
    for (const bad of ["photo-1", "", "1", `${id}x`]) {
      expect(displayUrlsSchema.safeParse({ ids: [bad] }).success).toBe(false);
    }
    expect(displayUrlsSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(displayUrlsSchema.safeParse({ ids: Array.from({ length: PHOTO_PAGE_MAX + 1 }, randomUUID) }).success).toBe(
      false,
    );
    expect(displayUrlsSchema.safeParse({ ids: [id], extra: true }).success).toBe(false);
    expect(displayUrlsSchema.safeParse({}).success).toBe(false);
  });

  it("accepts only a real random upload key, which is what the phone sends for each photograph", () => {
    const key = randomUUID();
    expect(uploadKeySchema.parse(key)).toBe(key);
    for (const bad of ["", "1", "photo-1", `${key}x`, ` ${key}`, key.replaceAll("-", ""), "x".repeat(10_000)]) {
      expect(uploadKeySchema.safeParse(bad).success).toBe(false);
    }
    expect(uploadKeySchema.safeParse(null).success).toBe(false);
  });

  it("accepts a first-page cursor and a real one, and refuses unknown fields and bad values", () => {
    const empty = { captureOn: null, createdAt: null, id: null };
    expect(glanceCursorSchema.parse(empty)).toEqual(empty);
    const real = { captureOn: "1998-04-12", createdAt: "2026-06-01T00:00:00Z", id: randomUUID() };
    expect(glanceCursorSchema.parse(real)).toEqual(real);
    expect(glanceCursorSchema.safeParse({ ...empty, extra: 1 }).success).toBe(false);
    expect(glanceCursorSchema.safeParse({ ...empty, createdAt: "not a date" }).success).toBe(false);
    expect(glanceCursorSchema.safeParse({ ...empty, captureOn: "12/04/1998" }).success).toBe(false);
    expect(glanceCursorSchema.safeParse({ ...empty, id: "nope" }).success).toBe(false);
  });
});

describe("oversized requests", () => {
  it("does not build an error for every entry of a huge list of bad school numbers", () => {
    const schema = createUploadFieldsSchema(now);
    const input = {
      captureYear: 1998,
      batchYear: 2002,
      house: null,
      occasion: null,
      occasionNote: null,
      schoolNumbers: Array.from({ length: 200_000 }, () => "xx"),
    };
    const result = schema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.length ?? Number.POSITIVE_INFINITY).toBeLessThan(1000);
  });

  it("refuses a huge list of photograph ids without an error for each", () => {
    const result = displayUrlsSchema.safeParse({ ids: Array.from({ length: 200_000 }, () => "nope") });
    expect(result.success).toBe(false);
    expect(result.error?.issues.length ?? Number.POSITIVE_INFINITY).toBeLessThan(1000);
  });
});
