import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUTS, type PhotoLayout } from "@/lib/photo-layout";
import { axe } from "@/screen-test/axe";
import { laidOut } from "@/screen-test/photo-layout";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postsOf } from "@/screen-test/photo-post";
import { archiveTiles } from "@/view-models/archive-tiles";
import { viewerDialog } from "@/screen-test/viewer-page";
import { sharedImages } from "@/view-models/photo-images";
import { useShared } from "@/view-models/use-shared";
import { SharedGallery } from "./shared-gallery";

vi.mock("@/view-models/use-shared", () => ({ useShared: vi.fn() }));

// The family view's grid and viewer. A visitor sees the photograph's own facts only: when it was taken, the batch, the
// house and the occasion. No member's name (not the uploader, not a tag), and nothing to do but look.
const open = photoCard(cardId(1), { uploader_username: "", tagged_usernames: [] });

function showing(over: Partial<ReturnType<typeof useShared>> = {}, layout: PhotoLayout = "grid") {
  vi.mocked(useShared).mockReturnValue({
    tiles: [],
    imagesFor: sharedImages,
    loading: false,
    error: null,
    canLoadMore: false,
    moreFailed: false,
    loadMore: vi.fn(),
    openPhoto: null,
    previousPhoto: null,
    nextPhoto: null,
    place: null,
    openPhotograph: vi.fn(),
    closePhotograph: vi.fn(),
    previousPhotograph: vi.fn(),
    nextPhotograph: vi.fn(),
    removePhotograph: vi.fn(),
    reachPost: vi.fn(),
    ...over,
  } as ReturnType<typeof useShared>);
  return render(laidOut(layout, <SharedGallery />));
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
      expect(within(viewer).queryByRole("button", { name: new RegExp(`^${name}`) })).not.toBeInTheDocument();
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

  // Even if the server were one day to send a name, the viewer's words and its menu leave it out. The full-size copy is for members.
  it("says only the batch and the caption in the viewer, has only Details in its menu, and never asks for the full-size copy", async () => {
    const named = photoCard(cardId(3), { uploader_username: "Asha", tagged_usernames: ["Vikram"], batch_year: 1998, occasion_note: "The relay team" });
    showing({ openPhoto: named, tiles: archiveTiles(postsOf([named]), sharedImages) });
    const viewer = viewerDialog();
    expect(within(viewer).getByText("Batch 1998")).toBeInTheDocument();
    expect(within(viewer).getByText("The relay team")).toBeInTheDocument();
    const user = userEvent.setup();
    for (let press = 0; press < 3; press += 1) await user.click(within(viewer).getByRole("button", { name: copy.archive.zoomIn }));
    await user.click(within(viewer).getByRole("button", { name: copy.photo.more }));
    expect(within(viewer).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([copy.photo.details]);
    expect(viewer.outerHTML).not.toMatch(/Asha|Vikram|master/);
  });

  // Even if the server were one day to send a name, the family view's own words leave it out.
  it.each(PHOTO_LAYOUTS)("names no member and offers no Like, Share or Report in the %s layout", async (layout) => {
    const named = photoCard(cardId(2), { uploader_username: "Asha", tagged_usernames: ["Vikram"], batch_year: 1998, occasion: "sports" });
    const { container } = showing({ tiles: archiveTiles(postsOf([named, open]), sharedImages) }, layout);
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(container.innerHTML).not.toMatch(new RegExp(`Asha|Vikram|${copy.photo.anonymous}|${copy.likes.like}|${copy.share.open}|${copy.report.open}`));
    expect(screen.queryByRole("group", { name: copy.likes.actions })).not.toBeInTheDocument();
    if (layout === "single") expect(screen.getAllByText("Batch 1998")).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("can be switched between the grid and one photograph at a time, once there are photographs", async () => {
    const view = showing({ tiles: archiveTiles(postsOf([open]), sharedImages) });
    await userEvent.setup().click(screen.getByText(copy.archive.layouts.single));
    expect(screen.getByRole("img")).toHaveAttribute("src", sharedImages(open).display);
    view.unmount();
    showing();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
