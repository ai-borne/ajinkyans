import { describe, expect, it } from "vitest";
import { PHOTO_IMAGE_VARIANTS } from "./photo-image";
import { legacyDisplayKey, legacyMasterKey, photoObjectKeys } from "./photo-keys";

describe("where a photograph's files are kept", () => {
  it("names one JPEG for every copy, from the photograph's id alone", () => {
    const keys = photoObjectKeys("abc");
    expect(keys).toEqual({ thumb: "photos/abc/thumb.jpg", display: "photos/abc/display.jpg", master: "photos/abc/master.jpg" });
    expect(Object.keys(keys).sort()).toEqual([...PHOTO_IMAGE_VARIANTS].sort());
  });

  it("still names the lossless files older photographs have", () => {
    expect([legacyDisplayKey("abc"), legacyMasterKey("abc")]).toEqual(["photos/abc/display.webp", "photos/abc/master.webp"]);
  });
});
