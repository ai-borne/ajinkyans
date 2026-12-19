import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NOTICE_KINDS, REPORT_DAILY_LIMIT, REPORT_HOLD_THRESHOLD, REPORT_NOTE_MAX, REPORT_REASONS } from "./constants";

// Each report number lives once, in constants.ts. The SQL has to repeat it (a migration cannot import TypeScript), so
// these tests keep the two in step: change one without the other and CI fails. The migration is found by what it
// creates, so this unit test needs neither a database nor the integration fixtures.
const migrations = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
const creators = readdirSync(migrations)
  .map((name) => readFileSync(join(migrations, name), "utf8").replace(/--.*$/gm, ""))
  .filter((text) => text.includes("create type public.report_reason"));
const sql = creators[0] ?? "";
const numbersAfter = (pattern: RegExp) => [...sql.matchAll(pattern)].map((match) => Number(match[1]));

describe("the reports migration agrees with constants.ts", () => {
  it("is exactly one migration: the one that creates the report reasons", () => {
    expect(creators).toHaveLength(1);
  });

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
