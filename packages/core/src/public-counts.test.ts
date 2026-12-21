import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fakeCoreClient, plainFailures } from "./fake-core-client";
import * as countsModule from "./public-counts";
import { fetchPublicCounts, isRealCounts, parsePublicCounts, type RealCounts } from "./public-counts";

// RealCounts is what the landing page will show. It can only come from parsing what public_counts() returned, so the
// page can only ever show the database's own figures (Sunil's decision: real counts, never inflated).
const row = (alumni: unknown, batches: unknown) => [{ alumni, batches }];

// Whole numbers across the range an integer column can hold, from a fixed seed so every run checks the same ones.
function wholeNumbers() {
  const fixed = [0, 1, 2, 9, 10, 99, 100, 1_000, 65_535, 2 ** 31 - 1];
  let state = 20261221;
  const drawn = Array.from({ length: 200 }, () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state;
  });
  return [...fixed, ...drawn];
}

describe("parsePublicCounts", () => {
  it("gives back exactly the numbers the database returned, for any whole number", () => {
    for (const alumni of wholeNumbers()) {
      const batches = Math.min(alumni, alumni % 97);
      const counts = parsePublicCounts(row(alumni, alumni === 0 ? 0 : Math.max(batches, 1)));
      expect(counts?.alumni).toBe(alumni);
      expect(counts?.batches).toBe(alumni === 0 ? 0 : Math.max(batches, 1));
    }
  });

  it("gives null for a negative, a fraction, a string or anything that is not a whole number", () => {
    for (const odd of [-1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 2, "5", "", null, undefined, true, 5n, {}, [5]]) {
      expect(parsePublicCounts(row(odd, 1))).toBeNull();
      expect(parsePublicCounts(row(5, odd))).toBeNull();
    }
  });

  it("gives null when a field is missing, or there is any field beyond the two", () => {
    expect(parsePublicCounts([{ alumni: 5 }])).toBeNull();
    expect(parsePublicCounts([{ batches: 2 }])).toBeNull();
    expect(parsePublicCounts([{ alumni: 5, batches: 2, names: ["Ravi"] }])).toBeNull();
  });

  it("gives null unless there is exactly one row", () => {
    for (const odd of [[], [...row(5, 2), ...row(5, 2)], { alumni: 5, batches: 2 }, null, undefined, "5,2"]) {
      expect(parsePublicCounts(odd)).toBeNull();
    }
  });

  it("gives null for figures the database cannot produce: more batches than members, or one without the other", () => {
    expect(parsePublicCounts(row(2, 3))).toBeNull();
    expect(parsePublicCounts(row(0, 1))).toBeNull();
    expect(parsePublicCounts(row(3, 0))).toBeNull();
  });
});

describe("RealCounts", () => {
  it("is made only by the parse, and cannot be changed afterwards", () => {
    const counts = parsePublicCounts(row(12, 3));
    expect(counts && isRealCounts(counts)).toBe(true);
    expect(Object.isFrozen(counts)).toBe(true);
    expect(() => {
      (counts as { alumni: number }).alumni = 1_000;
    }).toThrow(TypeError);
  });

  it("is never a lookalike: an object with the same numbers, a copy, or a parse result's copy is not one", () => {
    const counts = parsePublicCounts(row(12, 3));
    for (const lookalike of [{ alumni: 12, batches: 3 }, { ...counts }, structuredClone(counts), Object.create(counts)]) {
      expect(isRealCounts(lookalike)).toBe(false);
    }
  });

  it("cannot be written by hand: the type checker refuses an object literal", () => {
    // @ts-expect-error RealCounts carries a private brand that only the parse can give.
    const forged: RealCounts = { alumni: 12, batches: 3 };
    expect(isRealCounts(forged)).toBe(false);
  });

  it("has no other way in: the module offers only the call, the parse and the check", () => {
    expect(Object.keys(countsModule).sort()).toEqual(["fetchPublicCounts", "isRealCounts", "parsePublicCounts"]);
  });

  it("is never cast to: no source file outside the parse claims a value is RealCounts", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
    const skip = new Set(["node_modules", ".next", ".open-next", ".wrangler", "dist", "coverage", ".git"]);
    const sources = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (skip.has(name)) return [];
        if (statSync(path).isDirectory()) return sources(path);
        return /\.(ts|tsx)$/.test(name) ? [path] : [];
      });
    const casts = [...sources(join(root, "packages")), ...sources(join(root, "apps"))]
      .filter((path) => !path.endsWith("public-counts.ts") && !path.endsWith("public-counts.test.ts"))
      .filter((path) => /(as|<)\s*RealCounts\b|satisfies\s+RealCounts\b/.test(readFileSync(path, "utf8")));
    expect(casts).toEqual([]);
  });
});

describe("fetchPublicCounts", () => {
  it("asks public_counts with nothing to filter by, and gives back the parsed figures", async () => {
    const { client, asked } = fakeCoreClient({ data: row(12, 3) });
    const counts = await fetchPublicCounts(client);
    expect(asked).toEqual([["rpc", "public_counts", undefined]]);
    expect(counts && isRealCounts(counts)).toBe(true);
    expect({ alumni: counts?.alumni, batches: counts?.batches }).toEqual({ alumni: 12, batches: 3 });
  });

  it("gives null when the database refuses, answers oddly, or the call itself fails", async () => {
    for (const answer of [...plainFailures, { data: row(-1, 0) }, { data: null }]) {
      expect(await fetchPublicCounts(fakeCoreClient(answer).client)).toBeNull();
    }
  });
});
