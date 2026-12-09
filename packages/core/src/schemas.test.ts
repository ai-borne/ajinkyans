import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OCCASION_NOTE_MAX, OCCASIONS, PHOTO_PAGE_MAX, UPLOAD_BURST_LIMIT, UPLOAD_BURST_WINDOW_MINUTES } from "./constants";
import {
  createProfileInputSchema,
  createUploadFieldsSchema,
  displayNameFromGoogle,
  displayUrlsSchema,
  glanceLinkSchema,
  schoolNumberSchema,
} from "./schemas";

describe("school numbers", () => {
  it("accepts 1 to 6 digits", () => {
    expect(schoolNumberSchema.parse("1")).toBe("1");
    expect(schoolNumberSchema.parse("0042")).toBe("0042");
    expect(schoolNumberSchema.parse("123456")).toBe("123456");
  });

  it("rejects letters, empty values, and numbers that are too long", () => {
    expect(schoolNumberSchema.safeParse("12A").success).toBe(false);
    expect(schoolNumberSchema.safeParse("").success).toBe(false);
    expect(schoolNumberSchema.safeParse("1234567").success).toBe(false);
  });
});

describe("profile years", () => {
  const schema = createProfileInputSchema(new Date("2026-06-01T00:00:00Z"));
  const base = {
    username: "Ajinkya J",
    schoolNumber: "1204",
    joiningYear: 1990,
    passoutYear: 1996,
    juniorHouse: "shivaji" as const,
    seniorHouse: "tilak" as const,
    girlsHostel: false,
    city: "Pune",
    profession: null,
  };

  it("accepts a cadet span inside 1961 and next year", () => {
    expect(schema.parse(base).passoutYear).toBe(1996);
  });

  it("rejects a joining year after the pass-out year", () => {
    expect(schema.safeParse({ ...base, joiningYear: 1998, passoutYear: 1996 }).success).toBe(false);
  });

  it("rejects years before the school opened and more than one year ahead", () => {
    expect(schema.safeParse({ ...base, joiningYear: 1960, passoutYear: 1966 }).success).toBe(false);
    expect(schema.safeParse({ ...base, joiningYear: 2026, passoutYear: 2028 }).success).toBe(false);
  });

  it("accepts a school number and pass-out year without a joining year", () => {
    expect(schema.parse({ ...base, joiningYear: null }).joiningYear).toBeNull();
  });
});

describe("photograph captions", () => {
  const schema = createUploadFieldsSchema(new Date("2026-06-01T00:00:00Z"));
  const note = "a".repeat(160);
  const base = {
    captureYear: 1998,
    batchYear: 2002,
    house: "karve" as const,
    occasionNote: null as string | null,
    schoolNumbers: [] as string[],
  };

  it("accepts a 160-character note for every occasion and still allows none", () => {
    for (const occasion of OCCASIONS) {
      expect(schema.parse({ ...base, occasion: occasion.value, occasionNote: note }).occasionNote).toBe(note);
      expect(schema.parse({ ...base, occasion: occasion.value, occasionNote: null }).occasionNote).toBeNull();
    }
  });

  it("rejects a 161-character note", () => {
    expect(schema.safeParse({ ...base, occasion: "reunion", occasionNote: "a".repeat(161) }).success).toBe(false);
  });

  it("uses the same caption and burst limits as the database migration", () => {
    const migration = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations/20261208120000_capture_date_caption.sql"),
      "utf8",
    );
    expect(migration).toContain(`char_length(occasion_note) <= ${OCCASION_NOTE_MAX}`);
    expect(migration).toContain(`uploads >= ${UPLOAD_BURST_LIMIT}`);
    expect(migration).toContain(`interval '${UPLOAD_BURST_WINDOW_MINUTES} minutes'`);
  });
});

describe("display url batch", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("accepts a page of photograph ids and rejects a master variant", () => {
    expect(displayUrlsSchema.parse({ ids: [id] }).ids).toEqual([id]);
    expect(displayUrlsSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(displayUrlsSchema.safeParse({ ids: ["photo-1"] }).success).toBe(false);
    expect(displayUrlsSchema.safeParse({ ids: Array.from({ length: PHOTO_PAGE_MAX + 1 }, () => id) }).success).toBe(false);
    expect(displayUrlsSchema.safeParse({ ids: [id], variant: "master" }).success).toBe(false);
  });
});

describe("family link body", () => {
  it("accepts an empty body and rejects a token field", () => {
    expect(glanceLinkSchema.parse({})).toEqual({});
    expect(glanceLinkSchema.safeParse({ token: "secret" }).success).toBe(false);
  });
});

describe("google display names", () => {
  it("keeps a person's name and drops one the profile cannot store", () => {
    expect(displayNameFromGoogle("  Sunil   Pawar ")).toBe("Sunil Pawar");
    expect(displayNameFromGoogle("Sunil@Pawar")).toBeNull();
    expect(displayNameFromGoogle("")).toBeNull();
    expect(displayNameFromGoogle(null)).toBeNull();
  });
});
