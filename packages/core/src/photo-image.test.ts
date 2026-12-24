import { describe, expect, it } from "vitest";
import {
  DISPLAY_MAX_EDGE,
  MASTER_MAX_EDGE,
  FAMILY_IMAGE_SECONDS,
  FAMILY_IMAGE_VARIANTS,
  PHOTO_IMAGE_VARIANTS,
  THUMB_MAX_EDGE,
  sharedImagePath,
  isFamilyImageVariant,
  isPhotoImageVariant,
  photoIdPattern,
  photoImagePath,
  photoVersion,
  photoVersionPattern,
  variantMaxEdge,
} from "./index";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

describe("the fixed list of photograph copies", () => {
  it("is the thumbnail, the display file and the original, and nothing else", () => {
    expect([...PHOTO_IMAGE_VARIANTS]).toEqual(["thumb", "display", "master"]);
  });

  it("recognises only members of the list", () => {
    for (const variant of PHOTO_IMAGE_VARIANTS) expect(isPhotoImageVariant(variant)).toBe(true);
    for (const bad of ["", "THUMB", "thumb ", "../master", "display.webp", "constructor", "__proto__", "original"]) {
      expect(isPhotoImageVariant(bad)).toBe(false);
    }
    expect(isPhotoImageVariant(undefined)).toBe(false);
    expect(isPhotoImageVariant(7)).toBe(false);
  });

  it("gives each copy its longest side from the one set of sizes", () => {
    expect(variantMaxEdge("thumb")).toBe(THUMB_MAX_EDGE);
    expect(variantMaxEdge("display")).toBe(DISPLAY_MAX_EDGE);
    expect(variantMaxEdge("master")).toBe(MASTER_MAX_EDGE);
    expect(THUMB_MAX_EDGE).toBeLessThan(DISPLAY_MAX_EDGE);
    expect(DISPLAY_MAX_EDGE).toBeLessThan(MASTER_MAX_EDGE);
  });
});

describe("a photograph id", () => {
  it("is a UUID and nothing else", () => {
    expect(photoIdPattern.test(id)).toBe(true);
    expect(photoIdPattern.test(id.toUpperCase())).toBe(true);
    for (const bad of ["", "abc", `${id}x`, ` ${id}`, id.slice(1), `${id}\n`, "../../etc/passwd"]) {
      expect(photoIdPattern.test(bad)).toBe(false);
    }
  });
});

describe("the version of a photograph's files", () => {
  it("is the database's updated_at as digits only, down to the microsecond", () => {
    expect(photoVersion("2026-12-18T10:00:00.123456+00:00")).toBe("1797588000123456");
    expect(photoVersion("2026-12-18T10:00:00.123+00:00")).toBe("1797588000123000");
    expect(photoVersion("2026-12-18T10:00:00+00:00")).toBe("1797588000000000");
  });

  it("is the same for the same instant however the database writes it", () => {
    const same = [
      "2026-12-18T10:00:00.5+00:00",
      "2026-12-18T10:00:00.500000+00:00",
      "2026-12-18T10:00:00.5Z",
      "2026-12-18 10:00:00.5+00",
      "2026-12-18T15:30:00.5+05:30",
    ].map(photoVersion);
    expect(new Set(same).size).toBe(1);
    expect(same[0]).toBe("1797588000500000");
  });

  it("differs when the files were changed a microsecond later", () => {
    expect(photoVersion("2026-12-18T10:00:00.000001+00:00")).not.toBe(photoVersion("2026-12-18T10:00:00.000002+00:00"));
  });

  it("is nothing for a missing or unreadable time, so the address is left unversioned", () => {
    for (const bad of [null, undefined, "", "yesterday", "2026-13-45T10:00:00+00:00", "1797588000", "2026-12-18"]) {
      expect(photoVersion(bad as string | null | undefined)).toBeNull();
    }
  });

  it("always matches the pattern an address is checked against", () => {
    expect(photoVersionPattern.test(photoVersion("2026-12-18T10:00:00.123456+00:00") ?? "")).toBe(true);
    for (const bad of ["", "abc", "12 34", "1e9", "-1", "1".repeat(25), "../1", "1\n"]) {
      expect(photoVersionPattern.test(bad)).toBe(false);
    }
  });
});

describe("the address a photograph copy loads from", () => {
  const version = "1797588000123456";

  it("is built from the photograph's id and the copy, and carries the version when it has one", () => {
    expect(photoImagePath(id, "thumb", version)).toBe(`/api/v1/photos/${id}/image/thumb?v=${version}`);
    expect(photoImagePath(id, "display", version)).toBe(`/api/v1/photos/${id}/image/display?v=${version}`);
    expect(photoImagePath(id, "master", version)).toBe(`/api/v1/photos/${id}/image/master?v=${version}`);
  });

  it("is the bare address when there is no version", () => {
    for (const none of [undefined, null]) expect(photoImagePath(id, "thumb", none)).toBe(`/api/v1/photos/${id}/image/thumb`);
  });

  it("changes when the version changes, and only then", () => {
    expect(photoImagePath(id, "thumb", "1")).not.toBe(photoImagePath(id, "thumb", "2"));
    expect(photoImagePath(id, "thumb", "1")).toBe(photoImagePath(id, "thumb", "1"));
  });

  it("refuses to put anything but digits in the address", () => {
    for (const bad of ["a&b=c", "1/../x", "1 2", "<script>", "1\n", ""]) {
      expect(photoImagePath(id, "thumb", bad)).toBe(`/api/v1/photos/${id}/image/thumb`);
    }
  });
});

describe("the copies the family link may show", () => {
  it("stay in a visitor's browser for an hour at most, so they do not long outlive the link", () => {
    expect(FAMILY_IMAGE_SECONDS).toBe(60 * 60);
  });

  it("are the thumbnail and the display file, never the original", () => {
    expect([...FAMILY_IMAGE_VARIANTS]).toEqual(["thumb", "display"]);
    expect(isFamilyImageVariant("thumb")).toBe(true);
    expect(isFamilyImageVariant("display")).toBe(true);
    for (const bad of ["master", "", "THUMB", "../master", "constructor", undefined, 3]) expect(isFamilyImageVariant(bad)).toBe(false);
  });

  it("never point at the member's address, so a family browser never asks for a sign-in", () => {
    for (const variant of FAMILY_IMAGE_VARIANTS) expect(sharedImagePath(id, variant, "1")).not.toContain("/api/v1/photos/");
  });

  it("for a batch family link (Phase 11), load from the shared view's own address, checked by its own cookie", () => {
    expect(sharedImagePath(id, "thumb", "17")).toBe(`/api/v1/shared/photos/${id}/image/thumb?v=17`);
    expect(sharedImagePath(id, "display", null)).toBe(`/api/v1/shared/photos/${id}/image/display`);
  });
});

describe("an address with the server's proof in it", () => {
  const link = { by: "22222222-2222-4222-8222-222222222222", until: 1797588900, signature: "f".repeat(64) };
  const proof = `&by=${link.by}&until=${link.until}&sig=${link.signature}`;

  it("is the same address with the proof after it, for the thumbnail and the screen copy", () => {
    for (const variant of ["thumb", "display"] as const) {
      expect(photoImagePath(id, variant, "17", link)).toBe(`${photoImagePath(id, variant, "17")}${proof}`);
    }
  });

  it("never carries the proof for the original, or without the version the proof is about", () => {
    expect(photoImagePath(id, "master", "17", link)).toBe(photoImagePath(id, "master", "17"));
    expect(photoImagePath(id, "thumb", null, link)).toBe(photoImagePath(id, "thumb"));
    expect(photoImagePath(id, "thumb", "17", null)).toBe(photoImagePath(id, "thumb", "17"));
  });
});
