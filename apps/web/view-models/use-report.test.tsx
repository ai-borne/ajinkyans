import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_NOTE_MAX, REPORT_REASONS } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { DiagnosticReport } from "@/lib/diagnostics";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useReport } from "./use-report";

const reported = vi.hoisted(() => [] as DiagnosticReport[]);
vi.mock("@/lib/diagnostics", () => ({ deviceDiagnostics: () => ({ report: (report: DiagnosticReport) => void reported.push(report) }) }));

const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const reason = REPORT_REASONS[1];

function ready(answer: FakeAnswer | (() => Promise<FakeAnswer>) = {}) {
  const database = fakeSupabase({ photo_reports: answer });
  const { Providers } = withProviders(database.client);
  const hook = renderHook(() => useReport(photoId), { wrapper: Providers });
  return { database, ...hook };
}

beforeEach(() => {
  window.history.replaceState(null, "");
  reported.length = 0;
});

describe("useReport", () => {
  it("offers every reason the database knows, worded from the content file, and the note's limit", () => {
    const { result } = ready();
    expect(result.current.reasons).toEqual(REPORT_REASONS.map((value) => ({ value, label: copy.report.reasons[value] })));
    expect(result.current.noteMax).toBe(REPORT_NOTE_MAX);
    expect(result.current.noteHint).toBe(copy.report.noteHint(REPORT_NOTE_MAX));
  });

  it("cannot send until a reason is chosen", async () => {
    const { database, result } = ready();
    expect(result.current.canSend).toBe(false);
    await act(() => result.current.send());
    expect(database.asked).toEqual([]);
    act(() => result.current.choose(reason));
    expect(result.current.canSend).toBe(true);
  });

  it("sends only the photograph, the reason and the note, is busy meanwhile, then says thank you", async () => {
    const answer = held<FakeAnswer>();
    const { database, result } = ready(() => answer.promise);
    act(() => {
      result.current.choose(reason);
      result.current.setNote("  Not our school  ");
    });
    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.canSend).toBe(false);
    await act(async () => {
      answer.release({});
      await sending;
    });
    expect(database.asked).toEqual([["photo_reports"], ["photo_reports", "insert", { photo_id: photoId, reason, note: "Not our school" }]]);
    expect(result.current.busy).toBe(false);
    expect(result.current.sent).toBe(true);
    expect(result.current.message).toBeNull();
  });

  it("says, from the content file, why a refused report was not sent, and stays on the form", async () => {
    const refusals: [FakeAnswer, string][] = [
      [{ error: { code: "23505" } }, copy.report.alreadyReported],
      [{ error: { code: "P4290" } }, copy.report.dailyLimit],
      [{ error: { message: "denied" } }, copy.report.failed],
      ["throws", copy.report.failed],
    ];
    for (const [answer, words] of refusals) {
      const { result, unmount } = ready(answer);
      act(() => result.current.choose(reason));
      await act(() => result.current.send());
      expect(result.current.message).toBe(words);
      expect(result.current.sent).toBe(false);
      expect(result.current.busy).toBe(false);
      unmount();
    }
  });

  it("tells the makers when the database will not have a report, by its code alone, and not of an ordinary refusal", async () => {
    for (const answer of [{ error: { code: "23514", message: "my note" } }, { error: { code: "23505" } }, { error: { code: "P4290" } }, "throws"] as const) {
      const { result, unmount } = ready(answer);
      act(() => {
        result.current.choose(reason);
        result.current.setNote("my note");
      });
      await act(() => result.current.send());
      unmount();
    }
    expect(reported).toEqual([{ area: "report", step: "save", code: "23514" }]);
  });

  it("refuses a note over the limit before sending anything", async () => {
    const { database, result } = ready();
    act(() => {
      result.current.choose(reason);
      result.current.setNote("x".repeat(REPORT_NOTE_MAX + 1));
    });
    await act(() => result.current.send());
    expect(result.current.message).toBe(copy.report.noteTooLong(REPORT_NOTE_MAX));
    expect(database.asked).toEqual([]);
  });

  it("starts afresh each time the sheet is opened", async () => {
    const { result } = ready({ error: { code: "23505" } });
    act(() => result.current.sheet.show());
    act(() => {
      result.current.choose(reason);
      result.current.setNote("note");
    });
    await act(() => result.current.send());
    act(() => result.current.sheet.close());
    act(() => result.current.sheet.show());
    expect(result.current.reason).toBeNull();
    expect(result.current.note).toBe("");
    expect(result.current.message).toBeNull();
    expect(result.current.sent).toBe(false);
  });

  it("sends nothing without a session", async () => {
    const { Providers } = withProviders(null);
    const { result } = renderHook(() => useReport(photoId), { wrapper: Providers });
    act(() => result.current.choose(reason));
    expect(result.current.canSend).toBe(false);
    await act(() => result.current.send());
    expect(result.current.sent).toBe(false);
  });
});
