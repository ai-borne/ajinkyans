import { describe, expect, it } from "vitest";
import { REPORT_REASONS } from "./constants";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";
import { fetchOpenReports, fetchReportedPhotos, fetchReportHolds, summariseReports } from "./report-review";

const a = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const b = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const [notFromSchool, offensive, privacy] = REPORT_REASONS;
const report = (photo_id: string, reason: string, note: string | null = null) => ({ photo_id, reason, note });

describe("summariseReports", () => {
  it("gathers the open reports by photograph, in the order the first report on each arrived", () => {
    const summaries = summariseReports([report(b, offensive), report(a, privacy), report(b, offensive), report(b, notFromSchool)]);
    expect(summaries.map((summary) => [summary.photoId, summary.total])).toEqual([
      [b, 3],
      [a, 1],
    ]);
  });

  it("counts each reason, in the reasons' own order, leaving out reasons nobody chose", () => {
    const [summary] = summariseReports([report(a, offensive), report(a, notFromSchool), report(a, offensive)]);
    expect(summary?.reasons).toEqual([
      { reason: notFromSchool, count: 1 },
      { reason: offensive, count: 2 },
    ]);
  });

  it("keeps the notes that say something, and never who wrote them", () => {
    const [summary] = summariseReports([report(a, offensive, "  Not our school  "), report(a, privacy, "   "), report(a, privacy)]);
    expect(summary?.notes).toEqual(["Not our school"]);
    expect(Object.keys(summary ?? {}).sort()).toEqual(["notes", "photoId", "reasons", "total"]);
  });

  it("drops a row whose reason it does not know rather than guess", () => {
    expect(summariseReports([report(a, "spam")])).toEqual([]);
  });
});

describe("fetchOpenReports", () => {
  it("reads only the photograph, reason and note of each open report, oldest first; never the reporter", async () => {
    const database = fake({ data: [report(a, offensive), report(a, privacy, "Mine")] });
    expect(await fetchOpenReports(database.client)).toEqual({
      ok: true,
      reports: [{ photoId: a, total: 2, reasons: [{ reason: offensive, count: 1 }, { reason: privacy, count: 1 }], notes: ["Mine"] }],
    });
    expect(database.asked).toEqual([
      ["from", "photo_reports"],
      ["select", "photo_id, reason, note"],
      ["is", "resolved_at", null],
      ["order", "created_at", { ascending: true }],
    ]);
    expect(JSON.stringify(database.asked)).not.toMatch(/reporter/);
  });

  it("has failed when the database refuses (not an admin), answers oddly, or the call throws", async () => {
    for (const answer of [...plainFailures, { data: null }]) expect(await fetchOpenReports(fake(answer).client)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("fetchReportHolds", () => {
  it("reads which photographs reports held", async () => {
    const database = fake({ data: [{ photo_id: a }, { photo_id: b }] });
    expect(await fetchReportHolds(database.client)).toEqual({ ok: true, photoIds: new Set([a, b]) });
    expect(database.asked).toEqual([
      ["from", "photo_report_holds"],
      ["select", "photo_id"],
    ]);
  });

  it("has failed when that cannot be read", async () => {
    for (const answer of [...plainFailures, { data: null }]) expect(await fetchReportHolds(fake(answer).client)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("fetchReportedPhotos", () => {
  const row = { id: a, capture_on: "1997-06-21", capture_year: 1997, updated_at: "2026-12-01T00:00:00Z", moderation_status: "quarantined" };

  it("reads what a Review card needs for the reported photographs, through the admin's own session", async () => {
    const database = fake({ data: [row] });
    expect(await fetchReportedPhotos(database.client, [a, b, a])).toEqual(
      new Map([[a, { id: a, capture_on: "1997-06-21", capture_year: 1997, updated_at: "2026-12-01T00:00:00Z", held: true }]]),
    );
    expect(database.asked).toEqual([
      ["from", "photos"],
      ["select", "id, capture_on, capture_year, updated_at, moderation_status"],
      ["in", "id", [a, b]],
    ]);
  });

  it("asks nothing for no photographs, and knows none when they cannot be read, so the reports still show", async () => {
    const quiet = fake({ data: [row] });
    expect(await fetchReportedPhotos(quiet.client, [])).toEqual(new Map());
    expect(quiet.asked).toEqual([]);
    for (const answer of plainFailures) expect(await fetchReportedPhotos(fake(answer).client, [a])).toEqual(new Map());
  });
});
