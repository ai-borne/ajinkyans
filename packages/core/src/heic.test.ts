import { describe, expect, it } from "vitest";
import { isHeicBytes, usesDisplayP3 } from "./heic";

const ascii = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const u16 = (n: number) => [n >> 8, n & 255];
const u32 = (n: number) => [0, 0, ...u16(n)];
const box = (name: string, body: number[]) => [...u32(body.length + 8), ...ascii(name), ...body];
const wide = (text: string) => [...text].flatMap((letter) => [0, letter.charCodeAt(0)]);
const opening = (first: string, ...others: string[]) => box("ftyp", [...ascii(first), ...u32(0), ...others.flatMap(ascii)]);
const file = (...parts: number[][]) => Uint8Array.from(parts.flat());

describe("telling a HEIC by its bytes, whatever its name says", () => {
  it("knows the brands iPhones and Samsung phones write, first or among the others", () => {
    expect(isHeicBytes(file(opening("heic", "mif1", "MiHB")))).toBe(true);
    expect(isHeicBytes(file(opening("heix")))).toBe(true);
    expect(isHeicBytes(file(opening("mif1", "mif1", "heic")))).toBe(true);
  });

  it("does not take an AVIF, a video, another picture or words for one, so none of them fetches the decoder", () => {
    expect(isHeicBytes(file(opening("avif", "mif1", "miaf")))).toBe(false);
    expect(isHeicBytes(file(opening("isom", "mp42")))).toBe(false);
    expect(isHeicBytes(file([0xff, 0xd8, 0xff, 0xe1], opening("heic")))).toBe(false);
    expect(isHeicBytes(file(ascii("made up")))).toBe(false);
    expect(isHeicBytes(file([]))).toBe(false);
  });

  it("reads no brand from outside the opening box, however long the box says it is", () => {
    expect(isHeicBytes(file(opening("isom"), ascii("heic")))).toBe(false);
    expect(isHeicBytes(file([255, 255, 255, 255], ascii("ftypisom")))).toBe(false);
  });
});

describe("whether a HEIC is in the wider colours of an iPhone", () => {
  const profile = (name: string) => box("colr", [...ascii("prof"), ...Array<number>(40).fill(0), ...wide(name)]);
  const numbered = (primaries: number) => box("colr", [...ascii("nclx"), ...u16(primaries), ...u16(13), ...u16(6), 128]);

  it("says so for Apple's profile, and for the number that means the same", () => {
    expect(usesDisplayP3(file(opening("heic"), profile("Display P3")))).toBe(true);
    expect(usesDisplayP3(file(opening("heic"), numbered(12)))).toBe(true);
  });

  it("does not for ordinary colours, another profile, or a file that says nothing", () => {
    expect(usesDisplayP3(file(opening("heic"), numbered(1)))).toBe(false);
    expect(usesDisplayP3(file(opening("heic"), profile("sRGB IEC61966-2.1")))).toBe(false);
    expect(usesDisplayP3(file(opening("heic")))).toBe(false);
  });

  it("goes by the photograph's own colours, which come first, and never by words in the picture data", () => {
    expect(usesDisplayP3(file(opening("heic"), numbered(1), profile("Display P3")))).toBe(false);
    expect(usesDisplayP3(file(opening("heic"), box("mdat", profile("Display P3"))))).toBe(false);
  });

  it("is not led past the end of a file that is cut off or lies about its length", () => {
    expect(usesDisplayP3(file([255, 255, 255, 255], ascii("colrprof")))).toBe(false);
    expect(usesDisplayP3(file(u32(20), ascii("colrnclx")))).toBe(false);
  });
});
