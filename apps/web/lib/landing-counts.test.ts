import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PUBLIC_COUNTS_MIN_ALUMNI, parsePublicCounts, type RealCounts } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import { countsLine } from "./landing-counts.ts";

const real = (alumni: number, batches: number): RealCounts => {
  const counts = parsePublicCounts([{ alumni, batches }]);
  assert.ok(counts, `${alumni}, ${batches} should parse`);
  return counts;
};

const numbersIn = (line: string) => [...line.matchAll(/\d+/g)].map((match) => Number(match[0]));

describe("the landing page's counts line", () => {
  it("is the copy file's sentence, holding exactly the two figures the database returned", () => {
    for (const [alumni, batches] of [[100, 1], [100, 23], [101, 23], [142, 23], [5_000, 61], [Number.MAX_SAFE_INTEGER, 64]] as const) {
      const line = countsLine(real(alumni, batches));
      assert.equal(line, copy.home.counts(alumni, batches));
      assert.deepEqual(numbersIn(line ?? ""), [alumni, batches], `${line}`);
    }
  });

  it("is nothing when the database gave no answer", () => {
    assert.equal(countsLine(null), null);
  });

  it("is nothing below 100 alumni, however many batches they are from, and the real number from 100 on", () => {
    assert.equal(PUBLIC_COUNTS_MIN_ALUMNI, 100);
    for (const [alumni, batches] of [[0, 0], [1, 1], [50, 50], [99, 1], [99, 64]] as const) assert.equal(countsLine(real(alumni, batches)), null, `${alumni}`);
    assert.equal(countsLine(real(100, 23)), "100 alumni from 23 batches have joined.");
  });

  it("is nothing for a lookalike the parse did not make, so no other figure can reach the page", () => {
    // Forgeries, typed as never because nothing may claim to be RealCounts (packages/core/src/public-counts.test.ts).
    assert.equal(countsLine(Object.freeze({ alumni: 900, batches: 40 }) as never), null);
    assert.equal(countsLine({ ...real(300, 20) } as never), null);
  });
});

describe("the counts sentence in content/copy/home.ts", () => {
  it("follows English plural rules for each figure", () => {
    assert.equal(copy.home.counts(1, 1), "1 alumnus from 1 batch has joined.");
    assert.equal(copy.home.counts(2, 1), "2 alumni from 1 batch have joined.");
    assert.equal(copy.home.counts(142, 23), "142 alumni from 23 batches have joined.");
  });
});
