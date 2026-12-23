import { describe, expect, it } from "vitest";
import { DEVICE_PHOTO_DAYS, DEVICE_PHOTO_LIMITS, devicePhotoName, isDevicePhotoVariant, readDevicePhotoName } from "./device-photos";
import { PHOTO_IMAGE_VARIANTS } from "./photo-image";

const id = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";

describe("what a member's device may keep", () => {
  it("is 1,500 thumbnails and 150 screen-size copies for 30 days, and never the original", () => {
    expect(DEVICE_PHOTO_LIMITS).toEqual({ thumb: 1500, display: 150 });
    expect(DEVICE_PHOTO_DAYS).toBe(30);
    expect(PHOTO_IMAGE_VARIANTS.filter(isDevicePhotoVariant)).toEqual(["thumb", "display"]);
    for (const other of ["master", "original", "toString", "", null]) expect(isDevicePhotoVariant(other)).toBe(false);
  });
});

describe("the name a kept photograph goes by", () => {
  it("is its size, its id and its version, and can be read back", () => {
    const name = devicePhotoName({ variant: "thumb", id, version: "1766052000123456" });
    expect(name).toBe(`/device-photos/thumb/${id}/1766052000123456`);
    expect(readDevicePhotoName(name)).toEqual({ variant: "thumb", id, version: "1766052000123456" });
  });

  it("is not read from anything else, an address with something signed in it included", () => {
    const good = `/device-photos/thumb/${id}/17`;
    for (const bad of ["/archive", `/api/v1/photos/${id}/image/thumb`, good.replace("thumb", "master"), good.replace(id, "someone"), `${good}x`, `${good}/more`, `${good}?sig=abc`]) {
      expect(readDevicePhotoName(bad), bad).toBeNull();
    }
  });
});
