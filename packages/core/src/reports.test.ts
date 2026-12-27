import { describe, expect, it } from "vitest";
import { TEXT_EXAMPLES } from "./clean-text-examples";
import { REPORT_NOTE_MAX, REPORT_REASONS } from "./constants";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";
import { reportPhoto, resolvePhotoReports } from "./reports";

const a = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const reason = REPORT_REASONS[1];

describe("reportPhoto", () => {
  it("sends only the photograph, the reason and the trimmed note; the database fills in the reporter", async () => {
    const database = fake({});
    expect(await reportPhoto(database.client, { photoId: a, reason, note: "  Not ours  " })).toEqual({ ok: true });
    expect(database.asked).toEqual([
      ["from", "photo_reports"],
      ["insert", { photo_id: a, reason, note: "Not ours" }],
    ]);
  });

  it("sends no note when it is missing or only spaces", async () => {
    for (const note of [undefined, null, "", "   "]) {
      const database = fake({});
      await reportPhoto(database.client, { photoId: a, reason, note });
      expect(database.asked[1]).toEqual(["insert", { photo_id: a, reason, note: null }]);
    }
  });

  it(`refuses a note over ${REPORT_NOTE_MAX} characters before asking, as the database would`, async () => {
    const database = fake({});
    expect(await reportPhoto(database.client, { photoId: a, reason, note: "x".repeat(REPORT_NOTE_MAX + 1) })).toEqual({
      ok: false,
      reason: "note_too_long",
    });
    expect(database.asked).toEqual([]);
    expect(await reportPhoto(fake({}).client, { photoId: a, reason, note: "x".repeat(REPORT_NOTE_MAX) })).toEqual({ ok: true });
  });

  it("sends the note tidied, and measures it then, an emoji counted once", async () => {
    const most = "\u{1F44D}".repeat(REPORT_NOTE_MAX);
    for (const [typed, note] of [...TEXT_EXAMPLES.map(([, from, to]) => [from, to] as const), [`\u202E${most}\u200B`, most] as const]) {
      const database = fake({});
      expect(await reportPhoto(database.client, { photoId: a, reason, note: typed })).toEqual({ ok: true });
      expect(database.asked[1]).toEqual(["insert", { photo_id: a, reason, note }]);
    }
    expect(await reportPhoto(fake({}).client, { photoId: a, reason, note: `${most}a` })).toEqual({ ok: false, reason: "note_too_long" });
  });

  it("names the two refusals a member can act on: already reported, and the daily limit", async () => {
    expect(await reportPhoto(fake({ error: { code: "23505" } }).client, { photoId: a, reason })).toEqual({
      ok: false,
      reason: "already_reported",
    });
    expect(await reportPhoto(fake({ error: { code: "P4290" } }).client, { photoId: a, reason })).toEqual({
      ok: false,
      reason: "daily_limit",
    });
  });

  it("has failed for any other refusal, or when the call throws", async () => {
    for (const answer of plainFailures) {
      expect(await reportPhoto(fake(answer).client, { photoId: a, reason })).toMatchObject({ ok: false, reason: "failed" });
    }
  });

  it("passes on the database's short code with any other refusal, and none of its words", async () => {
    const answer = { error: { code: "23514", message: "a member's words" } };
    expect(await reportPhoto(fake(answer).client, { photoId: a, reason })).toEqual({ ok: false, reason: "failed", code: "23514" });
  });
});

describe("resolvePhotoReports", () => {
  it("asks resolve_photo_report to keep, and says how many reports it closed", async () => {
    const database = fake({ data: 3 });
    expect(await resolvePhotoReports(database.client, a, "keep")).toEqual({ ok: true, resolved: 3 });
    expect(database.asked).toEqual([["rpc", "resolve_photo_report", { p_photo_id: a, p_remove: false }]]);
  });

  it("asks it to remove", async () => {
    const database = fake({ data: 1 });
    expect(await resolvePhotoReports(database.client, a, "remove")).toEqual({ ok: true, resolved: 1 });
    expect(database.asked).toEqual([["rpc", "resolve_photo_report", { p_photo_id: a, p_remove: true }]]);
  });

  it("has failed when the database refuses (not an admin), answers with something odd, or the call throws", async () => {
    for (const answer of [...plainFailures, { data: null }, { data: "3" }]) {
      expect(await resolvePhotoReports(fake(answer).client, a, "keep")).toEqual({ ok: false, reason: "failed" });
    }
  });
});
