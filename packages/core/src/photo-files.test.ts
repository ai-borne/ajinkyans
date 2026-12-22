import { describe, expect, it } from "vitest";
import { isHeicFile, isPhotoFile } from "./photo-files";

describe("the kinds of file a member may choose", () => {
  it("allows JPEG, PNG, WebP, and HEIC by type or by file name", () => {
    expect(isPhotoFile({ name: "a.jpg", type: "image/jpeg" })).toBe(true);
    expect(isPhotoFile({ name: "a.png", type: "image/png" })).toBe(true);
    expect(isPhotoFile({ name: "a.webp", type: "image/webp" })).toBe(true);
    expect(isPhotoFile({ name: "a.heic", type: "image/heic" })).toBe(true);
    expect(isPhotoFile({ name: "A.JPEG", type: "" })).toBe(true);
    expect(isPhotoFile({ name: "scan.heif", type: "" })).toBe(true);
  });

  it("leaves SVG and anything else alone", () => {
    expect(isPhotoFile({ name: "a.svg", type: "image/svg+xml" })).toBe(false);
    expect(isPhotoFile({ name: "a.jpg.svg", type: "" })).toBe(false);
    expect(isPhotoFile({ name: "a.gif", type: "image/gif" })).toBe(false);
    expect(isPhotoFile({ name: "notes.pdf", type: "application/pdf" })).toBe(false);
    expect(isPhotoFile({ name: "noext", type: "" })).toBe(false);
  });
});

describe("HEIC files", () => {
  it("are known by type or by name, because some phones give no type", () => {
    expect(isHeicFile({ name: "a", type: "image/heic" })).toBe(true);
    expect(isHeicFile({ name: "A.HEIF", type: "" })).toBe(true);
    expect(isHeicFile({ name: "a.jpg", type: "image/jpeg" })).toBe(false);
  });
});
