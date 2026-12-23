import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_REASONS, photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useReportReview } from "./use-report-review";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

let kept = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => kept }));

const shown = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
const hidden = "7d3f5a52-0c2e-4f6e-9a55-000000000002";
const [notFromSchool, offensive] = REPORT_REASONS;
const updatedAt = "2026-12-01T00:00:00Z";
const reports = {
  data: [
    { photo_id: shown, reason: offensive, note: "Not ours" },
    { photo_id: hidden, reason: notFromSchool, note: null },
    { photo_id: shown, reason: offensive, note: null },
  ],
};
const photos = { data: [{ id: shown, capture_on: null, capture_year: 1997, updated_at: updatedAt, moderation_status: "quarantined" }] };

function ready(resolve: FakeAnswer | (() => Promise<FakeAnswer>) = { data: 2 }, open: FakeAnswer = reports) {
  const database = fakeSupabase({ photo_reports: open, photos }, { resolve_photo_report: resolve });
  const { Providers, queries } = withProviders(database.client);
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  const hook = renderHook(() => useReportReview(), { wrapper: Providers });
  return { database, invalidate, ...hook };
}

beforeEach(() => {
  kept = fakeDevicePhotos();
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
});

describe("useReportReview", () => {
  it("lists each reported photograph once, with its reasons worded and counted, its notes, and its picture", async () => {
    const { database, result } = ready();
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    const [first, second] = result.current.items;
    expect(first).toMatchObject({
      photoId: shown,
      total: copy.review.total(2),
      reasons: [copy.review.reasonCount(copy.report.reasons[offensive], 2)],
      notes: ["Not ours"],
      held: true,
      image: photoImagePath(shown, "display", photoVersion(updatedAt)),
    });
    expect(second).toMatchObject({ photoId: hidden, total: copy.review.total(1), image: null, held: false });
    expect(JSON.stringify(database.asked)).not.toMatch(/reporter/);
  });

  it("says the reports could not be read", async () => {
    const { result } = ready({ data: 0 }, { error: { message: "denied" } });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it("keeps through the database's admin-only function, is busy meanwhile, then reads everything again", async () => {
    const answer = held<FakeAnswer>();
    const { database, invalidate, result } = ready(() => answer.promise);
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    let keeping: Promise<void> = Promise.resolve();
    act(() => {
      keeping = result.current.keep(shown);
    });
    expect(result.current.busyId).toBe(shown);
    await act(async () => {
      answer.release({ data: 2 });
      await keeping;
    });
    expect(database.asked).toContainEqual(["rpc", "resolve_photo_report", { p_photo_id: shown, p_remove: false }]);
    expect(toast.success).toHaveBeenCalledWith(copy.review.kept);
    expect(invalidate).toHaveBeenCalled();
    expect(result.current.busyId).toBeNull();
    expect(kept.forget).not.toHaveBeenCalled();
  });

  it("removes only after the admin confirms, and a cancel sends nothing", async () => {
    const { database, result } = ready({ data: 1 });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    const removals = () => database.asked.filter((call) => call[0] === "rpc");
    await act(() => result.current.remove(hidden));
    expect(removals()).toEqual([]);
    act(() => result.current.askRemove(hidden));
    expect(result.current.confirmingRemove).toBe(hidden);
    act(() => result.current.cancelRemove());
    expect(result.current.confirmingRemove).toBeNull();
    act(() => result.current.askRemove(hidden));
    await act(() => result.current.remove(hidden));
    expect(removals()).toEqual([["rpc", "resolve_photo_report", { p_photo_id: hidden, p_remove: true }]]);
    expect(kept.forget.mock.calls).toEqual([[hidden]]);
    expect(toast.success).toHaveBeenCalledWith(copy.photo.removed);
    expect(result.current.confirmingRemove).toBeNull();
  });

  it("says, from the content file, that a refused Keep or Remove did not happen", async () => {
    const { result } = ready({ error: { message: "Only an admin can resolve reports" } });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    await act(() => result.current.keep(shown));
    expect(toast.error).toHaveBeenLastCalledWith(copy.review.keepFailed);
    act(() => result.current.askRemove(shown));
    await act(() => result.current.remove(shown));
    expect(toast.error).toHaveBeenLastCalledWith(copy.photo.removeFailed);
    expect(kept.forget).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
