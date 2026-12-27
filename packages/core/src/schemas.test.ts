import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanText } from "./clean-text";
import { HIDDEN_KINDS, KEPT_TEXT, TIDIED_TEXT } from "./clean-text-examples";
import { OCCASION_NOTE_MAX, OCCASIONS, PROFILE_TEXT_MAX, UPLOAD_BURST_LIMIT, UPLOAD_BURST_WINDOW_MINUTES } from "./constants";
import {
  createProfileInputSchema,
  createProfileUpdateSchema,
  createUploadFieldsSchema,
  displayNameFromSignIn,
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

describe("google display names", () => {
  it("keeps a person's name and drops one the profile cannot store", () => {
    expect(displayNameFromSignIn("  Sunil   Pawar ")).toBe("Sunil Pawar");
    expect(displayNameFromSignIn("Sunil@Pawar")).toBeNull();
    // Apple may give no name, and an address is never one, a hidden one least of all.
    for (const address of ["x7k2m9@privaterelay.appleid.com", "asha.rao@example.com"]) expect(displayNameFromSignIn(address)).toBeNull();
    expect(displayNameFromSignIn(undefined)).toBeNull();
    expect(displayNameFromSignIn("")).toBeNull();
    expect(displayNameFromSignIn(null)).toBeNull();
  });
});

describe("the text a member types, in every schema that takes any", () => {
  const profile = { username: "Ajinkya J", schoolNumber: "1204", joiningYear: null, passoutYear: 1996, juniorHouse: null, seniorHouse: null, girlsHostel: false, city: null, profession: null };
  const upload = { captureYear: null, batchYear: null, house: null, occasion: null, occasionNote: null, schoolNumbers: [] };
  const fields = [
    ["a caption", OCCASION_NOTE_MAX, (text: string) => createUploadFieldsSchema().safeParse({ ...upload, occasionNote: text }).data?.occasionNote],
    ["a new profile's city", PROFILE_TEXT_MAX, (text: string) => createProfileInputSchema().safeParse({ ...profile, city: text }).data?.city],
    ["a new profile's profession", PROFILE_TEXT_MAX, (text: string) => createProfileInputSchema().safeParse({ ...profile, profession: text }).data?.profession],
    ["a changed city", PROFILE_TEXT_MAX, (text: string) => createProfileUpdateSchema().safeParse({ ...profile, city: text }).data?.city],
    ["a changed profession", PROFILE_TEXT_MAX, (text: string) => createProfileUpdateSchema().safeParse({ ...profile, profession: text }).data?.profession],
  ] as const;

  it.each(fields)("%s is tidied, and never refused for what cannot be seen", (_name, max, save) => {
    for (const [, hidden] of HIDDEN_KINDS) expect(save(`Pu${hidden}ne`)).toBe("Pune");
    for (const [name, typed, saved] of [...KEPT_TEXT, ...TIDIED_TEXT]) expect(save(typed), name).toBe(saved);
    expect(save("\u200B".repeat(max * 5))).toBeNull();
  });

  it.each(fields)("%s is measured once it is tidied, an emoji counted once, as the database does", (_name, max, save) => {
    const most = "\u{1F44D}".repeat(max);
    expect(save(`\u202E${most}\u200B `)).toBe(cleanText(most));
    expect(save(`${most}a`)).toBeUndefined();
  });
});
