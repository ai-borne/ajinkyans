import { describe, expect, it } from "vitest";
import { createProfileInputSchema, displayNameFromGoogle, schoolNumberSchema } from "./schemas";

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

describe("google display names", () => {
  it("keeps a person's name and drops one the profile cannot store", () => {
    expect(displayNameFromGoogle("  Sunil   Pawar ")).toBe("Sunil Pawar");
    expect(displayNameFromGoogle("Sunil@Pawar")).toBeNull();
    expect(displayNameFromGoogle("")).toBeNull();
    expect(displayNameFromGoogle(null)).toBeNull();
  });
});
