import { describe, expect, it } from "vitest";
import { hasArchiveAccess, readCaptainReview, readVouchingEnabled } from "./access";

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

describe("readCaptainReview", () => {
  it("is on only when the database says exactly true, the opposite way round from vouching", () => {
    expect(readCaptainReview(true)).toBe(true);
    for (const other of [false, null, undefined]) expect(readCaptainReview(other)).toBe(false);
  });

  it("is off for anything that is not a real yes, so an odd answer can never give captains the power", () => {
    for (const odd of ["true", "on", 1, "1", {}, []]) expect(readCaptainReview(odd as never)).toBe(false);
  });
});
