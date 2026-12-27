import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import type { useUpload } from "@/view-models/use-upload";
import { UploadForm, UploadSendButton } from "./upload-form";

type Upload = ReturnType<typeof useUpload>;

const noCheck = { needed: false, failed: false, round: 0, ask: vi.fn(), drop: vi.fn(), onToken: vi.fn(), onAgain: vi.fn() };

// The form is checked against a made-up view-model, so what it draws is exactly what the view-model hands it.
let fake: Upload;

function model(over: Partial<Upload> = {}): Upload {
  return {
    busy: false,
    previews: [],
    progress: null,
    finished: null,
    submitEnabled: false,
    submitLabel: copy.upload.submit(0),
    signInHref: null,
    check: noCheck,
    words: null,
    onFiles: vi.fn(),
    onRemove: vi.fn(),
    onCannotDraw: vi.fn(),
    onShare: vi.fn(),
    onSubmit: vi.fn((event: { preventDefault: () => void }) => event.preventDefault()),
    ...over,
  } as Upload;
}

const progress = {
  percent: 40,
  text: copy.upload.progress(1, 3),
  valueText: copy.upload.progressValue(40, 1, 3),
  note: null,
  hint: null,
  failedText: null,
};

const cleared = {
  sentences: [copy.upload.addedManyArchive(2)],
  path: "/archive",
  linkLabel: copy.upload.viewArchive,
  canShare: true,
};
const held = { sentences: [copy.upload.addedHeld], path: "/photo/abc", linkLabel: copy.upload.viewPhoto, canShare: false };

const onSeeAdded = vi.fn();
const onChoose = vi.fn();

// As the sheet has them: what scrolls, and what stays in view under it.
function draw(batchYear: number | null = 2001, fullNote = false) {
  return render(
    <>
      <UploadForm upload={fake} siteKey="" batchYear={batchYear} fullNote={fullNote} onChoose={onChoose} onSeeAdded={onSeeAdded} />
      <UploadSendButton upload={fake} />
    </>,
  );
}

beforeEach(() => {
  fake = model();
  onSeeAdded.mockReset();
  onChoose.mockReset();
});

describe("UploadForm screen", () => {
  const words = { batchYear: "1985", house: "", occasion: "", occasionNote: "", schoolNumbers: "" };
  const batchField = () => screen.queryByRole("textbox", { name: copy.upload.batch });
  /** The batch as it would be sent. */
  const batchSent = (container: HTMLElement) => new FormData(container.querySelector("form")!).get("batchYear");

  it("says the batch it was opened with on one line, and sends it", () => {
    const { container } = draw(1998);
    expect(screen.getByText(copy.upload.batchLine("1998"))).toBeInTheDocument();
    expect(batchField()).toBeNull();
    expect(batchSent(container)).toBe("1998");
  });

  it("lets the member change the batch, or take it away", async () => {
    const { container } = draw(1998);
    await userEvent.click(screen.getByRole("button", { name: copy.upload.changeBatch }));
    expect(batchField()).toHaveFocus();
    expect(batchField()).toHaveValue("1998");
    await userEvent.clear(batchField()!);
    expect(batchSent(container)).toBe("");
    await userEvent.type(batchField()!, "2003");
    expect(batchSent(container)).toBe("2003");
  });

  it("asks for the batch where none is known", () => {
    draw(null);
    expect(batchField()).toHaveValue("");
  });

  // Words that differ from those already sent would begin a second post.
  it("keeps the words of an upload that is going on, whatever batch is on screen now", () => {
    fake = model({ busy: true, words });
    draw(2001).unmount();
    fake = model({ busy: true, words: { ...words, batchYear: "" } });
    draw(2001);
    expect(batchField()).toHaveValue("");
  });

  it("asks for the caption first, in sight, and keeps the rest under one line", async () => {
    const { container } = draw();
    const caption = screen.getByRole("textbox", { name: copy.upload.note });
    expect(container.querySelector("input:not([type=hidden]), select, textarea")).toBe(caption);
    expect(caption.closest("details")).toBeNull();
    const more = screen.getByText(copy.upload.details).closest("details")!;
    expect(container.querySelectorAll("details")).toHaveLength(1);
    expect(more).not.toHaveAttribute("open");
    expect(more.querySelector("summary svg")).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(screen.getByText(copy.upload.details));
    for (const [role, name] of [["combobox", copy.upload.house], ["combobox", copy.upload.occasion], ["textbox", copy.upload.tags]] as const) {
      expect(more).toContainElement(screen.getByRole(role, { name }));
    }
  });

  it("tells how photographs are kept in full when it is asked to, and otherwise in one line, with the way to the rest", () => {
    for (const [full, shown, hidden] of [[true, copy.upload.privacy, copy.upload.privacyShort], [false, copy.upload.privacyShort, copy.upload.privacy]] as const) {
      const { unmount } = draw(2001, full);
      expect(screen.getByText(shown)).toBeInTheDocument();
      expect(screen.queryByText(hidden)).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: copy.upload.privacyLink })).toHaveAttribute("href", "/privacy");
      unmount();
    }
  });

  it("says so when a check is needed and there is no key for it, and not otherwise", () => {
    draw().unmount();
    expect(screen.queryByText(copy.turnstile.missing)).not.toBeInTheDocument();
    fake = model({ busy: true, check: { ...noCheck, needed: true } });
    draw();
    expect(screen.getByText(copy.turnstile.missing)).toBeInTheDocument();
  });

  it("shows no progress bar and no finished state before anything is sent", () => {
    draw();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.share.button })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.upload.submit(0) })).toBeDisabled();
  });

  it("reports the progress bar's value to screen readers, with its range and a spoken summary", () => {
    fake = model({ busy: true, submitLabel: copy.upload.busy, progress });
    draw();
    const bar = screen.getByRole("progressbar", { name: copy.upload.progressName });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(bar).toHaveAttribute("aria-valuetext", copy.upload.progressValue(40, 1, 3));
  });

  it("draws the bar to the same width as its value, and says how many photographs are added", () => {
    fake = model({ busy: true, progress });
    draw();
    const fill = screen.getByRole("progressbar").firstElementChild as HTMLElement;
    expect(fill.style.width).toBe("40%");
    expect(screen.getByText(copy.upload.progress(1, 3))).toBeInTheDocument();
  });

  it("names the photographs that were not added, beside the bar, when one fails", () => {
    fake = model({ progress: { ...progress, percent: 66, failedText: copy.upload.notAdded(1) }, submitLabel: copy.upload.retry(1) });
    draw();
    expect(screen.getByText(copy.upload.notAdded(1))).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "66");
  });

  it("says beside the bar, and to screen readers, why nothing is moving", () => {
    fake = model({ busy: true, progress: { ...progress, note: copy.status.offlineUnsent(2) }, submitLabel: copy.upload.waitingForLine });
    draw();
    expect(screen.getByText(copy.status.offlineUnsent(2)).closest('[role="status"]')).not.toBeNull();
  });

  it("says whether the app can be closed while photographs are on their way", () => {
    fake = model({ busy: true, progress: { ...progress, hint: copy.upload.stayOpen } });
    draw();
    expect(screen.getByText(copy.upload.stayOpen)).toBeInTheDocument();
  });

  it("offers the way to sign in only when the session has ended", () => {
    draw().unmount();
    expect(screen.queryByRole("link", { name: copy.signIn })).not.toBeInTheDocument();
    fake = model({ signInHref: "/login" });
    draw();
    expect(screen.getByRole("link", { name: copy.signIn })).toHaveAttribute("href", "/login");
  });

  it("colours the bar with the progress tokens only", () => {
    fake = model({ busy: true, progress });
    const { container } = draw();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveClass("bg-progress-track");
    expect(bar.firstElementChild).toHaveClass("bg-progress-fill");
    expect(container.innerHTML).not.toMatch(/\b(?:cream|maroon|ink|gold)-\d|\b(?:cream|maroon)-|#[0-9a-f]{3,6}\b/i);
  });

  it("shows 'Tell your batch' in the finished state when the photographs passed the photo check", async () => {
    fake = model({ finished: cleared });
    draw();
    const done = screen.getByRole("region", { name: copy.upload.finishedTitle });
    expect(within(done).getByText(copy.upload.addedManyArchive(2))).toBeInTheDocument();
    expect(within(done).getByText(copy.share.prompt)).toBeInTheDocument();
    await userEvent.click(within(done).getByRole("button", { name: copy.share.button }));
    expect(fake.onShare).toHaveBeenCalledTimes(1);
    expect(within(done).getByRole("link", { name: copy.upload.viewArchive })).toHaveAttribute("href", "/archive");
    await userEvent.click(within(done).getByRole("link", { name: copy.upload.viewArchive }));
    expect(onSeeAdded).toHaveBeenCalledTimes(1);
  });

  it("does not show 'Tell your batch' for photographs that are held for review", () => {
    fake = model({ finished: held });
    draw();
    const done = screen.getByRole("region", { name: copy.upload.finishedTitle });
    expect(within(done).getByText(copy.upload.addedHeld)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.share.button })).not.toBeInTheDocument();
    expect(screen.queryByText(copy.share.prompt)).not.toBeInTheDocument();
    // The uploader can open it now, so the finish has somewhere to go.
    expect(within(done).getByRole("link", { name: copy.upload.viewPhoto })).toHaveAttribute("href", "/photo/abc");
  });

  it("announces the finished state to screen readers, and keeps the form ready for more photographs", () => {
    fake = model({ finished: cleared });
    const { container } = draw();
    expect(container.querySelector('[role="status"] [aria-labelledby]')).not.toBeNull();
    expect(screen.getByRole("button", { name: copy.upload.pick })).toBeEnabled();
  });

  it("hands dropped files, removals and the submit to the view-model", async () => {
    const onRemove = vi.fn();
    fake = model({
      previews: [{ id: "1:a.jpg", name: "a.jpg", previewUrl: "blob:a", copyUrl: undefined, status: "idle", error: null, note: null, held: false, canRemove: true }],
      onRemove,
      submitEnabled: true,
      submitLabel: copy.upload.submit(1),
    });
    draw();
    await userEvent.click(screen.getByRole("button", { name: copy.upload.removePhoto(1) }));
    expect(onRemove).toHaveBeenCalledWith("1:a.jpg");
    await userEvent.click(screen.getByRole("button", { name: copy.upload.pickMore }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: copy.upload.submit(1) }));
    expect(fake.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations while empty, sending, retrying or finished", async () => {
    for (const state of [
      model(),
      model({ busy: true, progress, submitLabel: copy.upload.busy }),
      model({ progress: { ...progress, failedText: copy.upload.notAdded(1) }, submitLabel: copy.upload.retry(1) }),
      model({ busy: true, progress: { ...progress, note: copy.status.waiting(2) }, submitLabel: copy.upload.busy }),
      model({ signInHref: "/login", submitLabel: copy.upload.retry(1) }),
      model({ finished: cleared }),
      model({ finished: held }),
    ]) {
      fake = state;
      const view = draw();
      expect(await axe(view.container)).toHaveNoViolations();
      view.unmount();
    }
  });
});
