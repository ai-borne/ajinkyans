import { describe, expect, it } from "vitest";
import { hasArchiveAccess, readVouchingEnabled } from "./access";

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
