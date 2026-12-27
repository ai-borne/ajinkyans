import { describe, expect, it } from "vitest";
import { anyOf, cleanText, textLength } from "./clean-text";
import { HEAVY_TEXT, mixedTexts, TEXT_EXAMPLES } from "./clean-text-examples";
import { STACKING_MARKS } from "./text-characters";

describe("the text a member types", () => {
  it.each(TEXT_EXAMPLES)("%s", (_name, typed, saved) => {
    expect(cleanText(typed)).toBe(saved);
  });

  it("is the same when it is cleaned twice, as it is by the app and then the database", () => {
    for (const text of [...TEXT_EXAMPLES.map(([, typed]) => typed), ...mixedTexts(5_000)]) {
      const once = cleanText(text);
      expect(cleanText(once)).toBe(once);
    }
  });

  it("loses what a database cannot hold: an empty character, and half of a pair", () => {
    expect(cleanText("Pu\u0000ne \uD83D")).toBe("Pune");
  });

  it("may be missing", () => {
    expect([cleanText(null), cleanText(undefined)]).toEqual([null, null]);
  });

  it.each(HEAVY_TEXT)("is cleaned quickly, however long: %s", (_name, text) => {
    const start = performance.now();
    cleanText(text);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("how long a text is", () => {
  it("is counted in whole characters, as the database counts it", () => {
    expect([textLength("abc"), textLength("\u{1F44D}"), textLength("सातारा")]).toEqual([3, 1, 6]);
  });
});

describe("the marks that can be stacked", () => {
  const listed = new RegExp(`^${anyOf(STACKING_MARKS)}$`, "u");

  it("are all marks, so no letter, number or emoji is ever counted as one", () => {
    const others = Array.from({ length: 0x110000 }, (_, code) => code)
      .filter((code) => code < 0xd800 || code > 0xdfff)
      .filter((code) => listed.test(String.fromCodePoint(code)) && !/\p{M}/u.test(String.fromCodePoint(code)));
    expect(others).toEqual([]);
  });

  it.each([["Latin", "\u0301"], ["Hebrew", "\u05B8"], ["Arabic", "\u0651"], ["Devanagari", "\u0902"], ["Thai", "\u0E49"], ["enclosing", "\u20DD"], ["musical", "\u{1D165}"]])(
    "include the %s ones",
    (_script, mark) => expect(listed.test(mark)).toBe(true),
  );
});
