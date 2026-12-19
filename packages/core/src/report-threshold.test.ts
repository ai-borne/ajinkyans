import { describe, expect, it } from "vitest";
import { NOTICE_KINDS, REPORT_DAILY_LIMIT, REPORT_HOLD_THRESHOLD, REPORT_NOTE_MAX, REPORT_REASONS } from "./constants";
import { readSupabase } from "./definer-chain-fixture";
import { reportsBlocksName } from "./reports-blocks-fixture";

// Each report number lives once, in constants.ts. The SQL has to repeat it (a migration cannot import TypeScript), so
// these tests keep the two in step: change one without the other and CI fails.
const sql = readSupabase(`migrations/${reportsBlocksName}.sql`).replace(/--.*$/gm, "");
const numbersAfter = (pattern: RegExp) => [...sql.matchAll(pattern)].map((match) => Number(match[1]));

describe("the reports migration agrees with constants.ts", () => {
  it("holds a photograph at REPORT_HOLD_THRESHOLD different members", () => {
    const found = numbersAfter(/v_reporters >= (\d+)/g);
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set([REPORT_HOLD_THRESHOLD]));
  });

  it("caps each member at REPORT_DAILY_LIMIT reports a day", () => {
    const found = numbersAfter(/v_today >= (\d+)/g);
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set([REPORT_DAILY_LIMIT]));
  });

  it("keeps a note to REPORT_NOTE_MAX characters", () => {
    expect(numbersAfter(/char_length\(note\) <= (\d+)/g)).toEqual([REPORT_NOTE_MAX]);
  });

  it("offers exactly the reasons in REPORT_REASONS, in order", () => {
    const list = /create type public\.report_reason as enum \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    expect(list.split(",").map((item) => item.trim().replace(/'/g, ""))).toEqual([...REPORT_REASONS]);
  });

  it("writes report notices only with the kinds named in NOTICE_KINDS", () => {
    const kinds = [...sql.matchAll(/'(photo_[a-z_]+)'/g)].map((match) => match[1]);
    expect(kinds.length).toBeGreaterThan(0);
    expect(new Set(kinds)).toEqual(new Set([NOTICE_KINDS.report, NOTICE_KINDS.reportHold]));
  });

  it("keeps the numbers sensible: three different members, a cap above the threshold, a short note", () => {
    expect(REPORT_HOLD_THRESHOLD).toBe(3);
    expect(REPORT_DAILY_LIMIT).toBeGreaterThan(REPORT_HOLD_THRESHOLD);
    expect(REPORT_NOTE_MAX).toBe(200);
  });
});
