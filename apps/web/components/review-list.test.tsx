import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HeldPhoto } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeSupabase } from "@/screen-test/fake-supabase";
import { useReportReview, type ReportItem } from "@/view-models/use-report-review";
import { useReview } from "@/view-models/use-review";
import { ReviewList } from "./review-list";

vi.mock("@/view-models/use-review", async (actual) => ({ ...(await actual<object>()), useReview: vi.fn() }));
vi.mock("@/view-models/use-report-review", () => ({ useReportReview: vi.fn() }));

const client = fakeSupabase().client;
const heldPhoto = (id: string): HeldPhoto => ({
  id,
  uploader_id: "u1",
  uploader_username: "Meera",
  capture_year: 1997,
  capture_on: null,
  batch_year: null,
  house: null,
  occasion: null,
  occasion_note: null,
  moderation_status: "quarantined",
  created_at: "2026-12-01T00:00:00Z",
});
const plain = heldPhoto("held-plain");
const byReports = heldPhoto("held-reports");
const reported: ReportItem = {
  photoId: "held-reports",
  total: copy.review.total(3),
  reasons: [copy.review.reasonCount(copy.report.reasons.offensive, 2), copy.review.reasonCount(copy.report.reasons.privacy, 1)],
  notes: ["Not ours"],
  held: true,
  image: "/api/v1/photos/held-reports/image/display",
  alt: copy.archive.alt("1997"),
};
const unseen: ReportItem = { ...reported, photoId: "gone", total: copy.review.total(1), reasons: [], notes: [], held: false, image: null };

const held = { allow: vi.fn(), askRemove: vi.fn(), cancelRemove: vi.fn(), remove: vi.fn() };
const reports = { keep: vi.fn(), askRemove: vi.fn(), cancelRemove: vi.fn(), remove: vi.fn() };

function showing(heldOver: object = {}, reportsOver: object = {}) {
  vi.mocked(useReview).mockReturnValue({
    client,
    photos: [plain, byReports],
    imagesFor: () => ({ thumb: null, display: null }),
    loading: false,
    failed: false,
    busyId: null,
    heldByReports: (id: string) => id === byReports.id,
    confirmingRemove: null,
    ...held,
    ...heldOver,
  } as unknown as ReturnType<typeof useReview>);
  vi.mocked(useReportReview).mockReturnValue({
    client,
    loading: false,
    failed: false,
    items: [reported, unseen],
    busyId: null,
    confirmingRemove: null,
    ...reports,
    ...reportsOver,
  } as unknown as ReturnType<typeof useReportReview>);
  return render(<ReviewList />);
}

const part = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("section")!;

beforeEach(() => {
  for (const spy of [...Object.values(held), ...Object.values(reports)]) spy.mockClear();
});

describe("ReviewList screen", () => {
  it("has two parts, Held photographs and Reports, titled from the content file", () => {
    showing();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([copy.review.heldTitle, copy.review.reportsTitle]);
    expect(within(part(copy.review.reportsTitle)).getByText(copy.review.reportsLede)).toBeInTheDocument();
  });

  it("marks a photograph reports held, and sends the admin to Reports for it instead of offering Allow", () => {
    showing();
    const items = within(part(copy.review.heldTitle)).getAllByRole("listitem");
    expect(within(items[0]!).getByText(copy.review.held)).toBeInTheDocument();
    expect(within(items[0]!).getByRole("button", { name: copy.review.allow })).toBeInTheDocument();
    expect(within(items[1]!).getByText(copy.review.heldByReports)).toBeInTheDocument();
    expect(within(items[1]!).getByText(copy.review.decideUnderReports)).toBeInTheDocument();
    expect(within(items[1]!).queryByRole("button")).not.toBeInTheDocument();
  });

  it("allows a held photograph, and removes one only after the admin confirms", async () => {
    const user = userEvent.setup();
    const view = showing();
    const first = within(part(copy.review.heldTitle)).getAllByRole("listitem")[0]!;
    await user.click(within(first).getByRole("button", { name: copy.review.allow }));
    expect(held.allow).toHaveBeenCalledWith(plain.id);
    await user.click(within(first).getByRole("button", { name: copy.photo.remove }));
    expect(held.askRemove).toHaveBeenCalledWith(plain.id);
    expect(held.remove).not.toHaveBeenCalled();
    view.unmount();
    showing({ confirmingRemove: plain.id });
    const asking = within(part(copy.review.heldTitle)).getAllByRole("listitem")[0]!;
    expect(within(asking).getByText(copy.review.removeAsk)).toBeInTheDocument();
    await user.click(within(asking).getByRole("button", { name: copy.review.removeYes }));
    expect(held.remove).toHaveBeenCalledWith(plain.id);
    await user.click(within(asking).getByRole("button", { name: copy.review.cancel }));
    expect(held.cancelRemove).toHaveBeenCalled();
  });

  it("lists each reported photograph with its count, reasons and notes, and never a reporter", () => {
    showing();
    const [first, second] = within(part(copy.review.reportsTitle)).getAllByRole("listitem").filter((item) => item.parentElement?.dataset.reports != null);
    expect(within(first!).getByRole("img", { name: reported.alt })).toHaveAttribute("src", reported.image);
    expect(within(first!).getByText(reported.total)).toBeInTheDocument();
    for (const reason of reported.reasons) expect(within(first!).getByText(reason)).toBeInTheDocument();
    expect(within(first!).getByText("Not ours")).toBeInTheDocument();
    expect(within(first!).getByText(copy.review.held)).toBeInTheDocument();
    expect(within(second!).getByText(copy.review.unavailable)).toBeInTheDocument();
    expect(within(second!).queryByRole("img")).not.toBeInTheDocument();
  });

  it("keeps through the view-model, and removes only after the admin confirms", async () => {
    const user = userEvent.setup();
    const view = showing();
    const list = () => within(part(copy.review.reportsTitle));
    await user.click(list().getAllByRole("button", { name: copy.review.keep })[0]!);
    expect(reports.keep).toHaveBeenCalledWith(reported.photoId);
    await user.click(list().getAllByRole("button", { name: copy.photo.remove })[1]!);
    expect(reports.askRemove).toHaveBeenCalledWith(unseen.photoId);
    expect(reports.remove).not.toHaveBeenCalled();
    view.unmount();
    showing({}, { confirmingRemove: unseen.photoId });
    expect(list().getByText(copy.review.removeAsk)).toBeInTheDocument();
    await user.click(list().getByRole("button", { name: copy.review.removeYes }));
    expect(reports.remove).toHaveBeenCalledWith(unseen.photoId);
  });

  it("disables a photograph's buttons while its decision is on its way", () => {
    showing({ busyId: plain.id }, { busyId: reported.photoId });
    const first = within(part(copy.review.heldTitle)).getAllByRole("listitem")[0]!;
    expect(within(first).getByRole("button", { name: copy.review.allow })).toBeDisabled();
    expect(within(part(copy.review.reportsTitle)).getAllByRole("button", { name: copy.review.keep })[0]).toBeDisabled();
  });

  it("says, from the content file, when each part is loading, failed or empty", () => {
    const view = showing({ loading: true }, { loading: true });
    expect(screen.getByText(copy.review.loading)).toBeInTheDocument();
    expect(screen.getByText(copy.review.reportsLoading)).toBeInTheDocument();
    view.unmount();
    const failed = showing({ failed: true }, { failed: true });
    expect(screen.getByText(copy.review.failed)).toBeInTheDocument();
    expect(screen.getByText(copy.review.reportsFailed)).toBeInTheDocument();
    failed.unmount();
    showing({ photos: [] }, { items: [] });
    expect(screen.getByText(copy.review.empty)).toBeInTheDocument();
    expect(screen.getByText(copy.review.reportsEmpty)).toBeInTheDocument();
  });

  it("has no accessibility violations, asking to confirm included", async () => {
    const { container } = showing({ confirmingRemove: plain.id }, { confirmingRemove: reported.photoId });
    expect(await axe(container)).toHaveNoViolations();
  });
});
