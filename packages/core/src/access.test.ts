import { describe, expect, it } from "vitest";
import { hasArchiveAccess, isAdmin, readVouchingEnabled } from "./access";

describe("archive access", () => {
  it("admits a saved profile while vouching is suppressed", () => {
    expect(hasArchiveAccess("pending", false)).toBe(true);
    expect(hasArchiveAccess("vouched", false)).toBe(true);
  });

  it("keeps the vouch wall when vouching is on", () => {
    expect(hasArchiveAccess("pending", true)).toBe(false);
    expect(hasArchiveAccess("vouched", true)).toBe(true);
    expect(hasArchiveAccess(null, true)).toBe(false);
    expect(hasArchiveAccess(null, false)).toBe(false);
  });

  it("treats a missing flag as vouching still on", () => {
    expect(readVouchingEnabled(false)).toBe(false);
    expect(readVouchingEnabled(true)).toBe(true);
    expect(readVouchingEnabled(null)).toBe(true);
    expect(readVouchingEnabled(undefined)).toBe(true);
  });
});

describe("isAdmin", () => {
  it("is true for the admin role only", () => {
    expect(isAdmin("admin")).toBe(true);
    expect(isAdmin("alumnus")).toBe(false);
  });

  it("is false for every other role the database type still lists, so a retired value can never mean more", async () => {
    const { profileRoles } = await import("./database");
    for (const role of profileRoles.filter((value) => value !== "admin")) expect(isAdmin(role)).toBe(false);
  });

  it("is false for anything odd: no role, another case, padding, or not a string at all", () => {
    for (const odd of [null, undefined, "", "Admin", " admin", "admin ", 1, {}, []]) expect(isAdmin(odd as never)).toBe(false);
  });
});
