import { describe, expect, it } from "vitest";
import {
  DISPLAY_MAX_EDGE,
  MASTER_MAX_EDGE,
  PHOTO_IMAGE_CACHE_SECONDS,
  PHOTO_IMAGE_VARIANTS,
  THUMB_MAX_EDGE,
  isPhotoImageVariant,
  photoIdPattern,
  photoImagePath,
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

describe("the one address a photograph copy loads from", () => {
  it("is built from the photograph's id and the copy, and never changes", () => {
    expect(photoImagePath(id, "thumb")).toBe(`/api/v1/photos/${id}/image/thumb`);
    expect(photoImagePath(id, "display")).toBe(`/api/v1/photos/${id}/image/display`);
    expect(photoImagePath(id, "master")).toBe(`/api/v1/photos/${id}/image/master`);
  });

  it("carries nothing that changes between visits, so the browser can keep the file", () => {
    for (const variant of PHOTO_IMAGE_VARIANTS) expect(photoImagePath(id, variant)).not.toMatch(/[?&=]/);
  });

  it("lets a browser keep a file for a day and then ask again", () => {
    expect(PHOTO_IMAGE_CACHE_SECONDS).toBe(24 * 60 * 60);
  });
});
