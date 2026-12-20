import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { sharedImages } from "@/view-models/photo-images";
import { useShared } from "@/view-models/use-shared";
import { SharedGallery } from "./shared-gallery";

vi.mock("@/view-models/use-shared", () => ({ useShared: vi.fn() }));

// The family view's grid and viewer. A visitor sees the photograph's own facts only: when it was taken, the batch, the
// house and the occasion. No member's name (not the uploader, not a tag), and nothing to do but look.
const open = photoCard(cardId(1), { uploader_username: "", tagged_usernames: [] });

function showing(over: Partial<ReturnType<typeof useShared>> = {}) {
  vi.mocked(useShared).mockReturnValue({
    tiles: [],
    imagesFor: sharedImages,
    loading: false,
    error: null,
    canLoadMore: false,
    loadMore: vi.fn(),
    openPhoto: null,
    hasPrevious: false,
    hasNext: false,
    openPhotograph: vi.fn(),
    closePhotograph: vi.fn(),
    previousPhotograph: vi.fn(),
    nextPhotograph: vi.fn(),
    removePhotograph: vi.fn(),
    ...over,
  } as ReturnType<typeof useShared>);
  return render(<SharedGallery />);
}

beforeEach(() => window.history.replaceState(null, ""));

describe("SharedGallery screen", () => {
  it("says when there is nothing to show yet, from the content file", () => {
    showing();
    expect(screen.getByText(copy.shared.empty)).toBeInTheDocument();
  });

  it("shows the open photograph's own facts but no member's name, and offers no Like, Share or Report", async () => {
    const { container } = showing({ openPhoto: open });
    const viewer = screen.getByRole("dialog", { name: copy.archive.alt("21 Jun 1998") });
    for (const name of [copy.likes.like, copy.share.open, copy.report.open]) {
      expect(within(viewer).queryByRole("button", { name })).not.toBeInTheDocument();
    }
    await userEvent.setup().click(within(viewer).getByRole("button", { name: copy.photo.details }));
    const details = screen.getByRole("dialog", { name: copy.photo.details });
    expect(within(details).getByText(copy.photo.detailLabels.taken)).toBeInTheDocument();
    expect(within(details).queryByText(copy.photo.detailLabels.uploadedBy)).not.toBeInTheDocument();
    expect(within(details).queryByText(copy.photo.anonymous)).not.toBeInTheDocument();
    expect(within(details).queryByText(copy.photo.detailLabels.tagged)).not.toBeInTheDocument();
    expect(within(details).queryByRole("link")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
