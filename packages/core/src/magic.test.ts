import { describe, expect, it } from "vitest";
import { detectImageKind, looksLikeSvg } from "./magic";

describe("image magic bytes", () => {
  it("recognises jpeg, png, and webp", () => {
    expect(detectImageKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(
      detectImageKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe("png");
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    expect(detectImageKind(webp)).toBe("webp");
  });

  it("rejects gif and svg", () => {
    const gif = new TextEncoder().encode("GIF89a");
    expect(detectImageKind(gif)).toBeNull();
    expect(looksLikeSvg(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBe(
      true,
    );
    expect(looksLikeSvg(new TextEncoder().encode("<?xml version='1.0'?><svg></svg>"))).toBe(true);
  });
});
