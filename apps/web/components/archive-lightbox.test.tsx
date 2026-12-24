import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ViewerPage, viewerUrl } from "@/screen-test/viewer-page";
import { ShareButton } from "./share-button";

const urlOf = viewerUrl;
const Page = ViewerPage;

beforeEach(() => {
  window.history.replaceState(null, "");
  document.body.style.overflow = "";
  vi.stubGlobal("Image", class { decoding = ""; src = ""; });
});
afterEach(() => vi.unstubAllGlobals());

async function openFirst() {
  const user = userEvent.setup();
  const view = render(<Page />);
  await user.click(screen.getByRole("button", { name: "Tile 1" }));
  return { user, ...view };
}

const shown = () => screen.getByRole("img", { name: /Photograph/ });

describe("ArchiveLightbox screen", () => {
  it("fills the screen with the near-black viewer colour and shows the large picture from its versioned address", async () => {
    await openFirst();
    const dialog = screen.getByRole("dialog", { name: "Photograph 1" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("fixed", "inset-0", "bg-viewer", "text-on-viewer");
    expect(shown()).toHaveAttribute("src", urlOf(0));
    expect(screen.queryByText("21 Jun 1997")).not.toBeInTheDocument();
  });

  it("has a Details button, named from the content file, that opens the photograph's details over the viewer", async () => {
    const { user } = await openFirst();
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    const sheet = screen.getByRole("dialog", { name: copy.photo.details });
    expect(sheet).toHaveTextContent("21 Jun 1997");
    expect(screen.getByRole("dialog", { name: "Photograph 1" })).toBeInTheDocument();
  });

  it("puts the action row it is handed under the photograph, opens the Share sheet over the viewer, and closes only the sheet on Escape", async () => {
    const user = userEvent.setup();
    render(<Page actionRow={<ShareButton context={{ kind: "photo", photoId: "7d3f5a52-0c2e-4f6e-9a55-000000000001", updatedAt: null }} role="alumnus" variant="viewer" />} />);
    await user.click(screen.getByRole("button", { name: "Tile 1" }));
    const share = within(screen.getByRole("dialog", { name: "Photograph 1" })).getByRole("button", { name: copy.share.open });
    expect(share).toHaveClass("touch-target");
    await user.click(share);
    expect(screen.getByRole("dialog", { name: copy.share.title })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: copy.share.title })).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Photograph 1" })).toBeInTheDocument();
    expect(share).toHaveFocus();
  });

  it("has no Share or Like control when the screen hands it no row, as on the family view", async () => {
    await openFirst();
    expect(screen.queryByRole("button", { name: copy.share.open })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.likes.like })).not.toBeInTheDocument();
  });

  it("shows no raw ISO date anywhere in the viewer, with the details open or closed", async () => {
    const { user } = await openFirst();
    const iso = /\d{4}-\d{2}-\d{2}/;
    const everything = () => [document.body.innerHTML, ...[...document.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label"))].join(" ");
    expect(everything()).not.toMatch(iso);
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    expect(everything()).not.toMatch(iso);
  });

  it("closes on Escape and gives the focus back to the tile it opened from", async () => {
    const { user } = await openFirst();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Tile 1" })).toHaveFocus();
  });

  it("closes when the back button is pressed", async () => {
    await openFirst();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Tile 1" })).toHaveFocus();
  });

  it("closes from the close button, and from a press on the dark space around the picture", async () => {
    const { user } = await openFirst();
    await user.click(screen.getByRole("button", { name: copy.archive.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Tile 2" }));
    await user.click(screen.getByRole("dialog"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("moves with the arrow keys and stops at the first and the last photograph", async () => {
    const { user } = await openFirst();
    await user.keyboard("{ArrowLeft}");
    expect(shown()).toHaveAttribute("src", urlOf(0));
    await user.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", urlOf(1));
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(shown()).toHaveAttribute("src", urlOf(2));
    expect(screen.getByRole("button", { name: copy.archive.next })).toBeDisabled();
  });

  it("moves with the previous and next buttons", async () => {
    const { user } = await openFirst();
    expect(screen.getByRole("button", { name: copy.archive.previous })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: copy.archive.next }));
    expect(shown()).toHaveAttribute("src", urlOf(1));
    await user.click(screen.getByRole("button", { name: copy.archive.previous }));
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });

  it("puts the focus inside the viewer when it opens and keeps it there while Tab is pressed", async () => {
    const { user } = await openFirst();
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let press = 0; press < 12; press += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let press = 0; press < 12; press += 1) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("wraps Tab from the last control to the first, and Shift+Tab from the first to the last", async () => {
    const { user } = await openFirst();
    const close = screen.getByRole("button", { name: copy.archive.close });
    const next = screen.getByRole("button", { name: copy.archive.next });
    next.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(next).toHaveFocus();
  });

  it("gives the focus back to the tile of the photograph it ended on", async () => {
    const { user } = await openFirst();
    await user.keyboard("{ArrowRight}{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Tile 2" })).toHaveFocus();
  });

  it("stops the page behind it from scrolling while it is open, and only then", async () => {
    const { user } = await openFirst();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.body.style.overflow).toBe(""));
  });

  it("gives every control room for a finger, and links to the photograph's own page from its details", async () => {
    const { user } = await openFirst();
    for (const button of screen.getAllByRole("button").filter((item) => item.closest("[role=dialog]"))) {
      expect(button).toHaveClass("touch-target");
    }
    expect(screen.queryByRole("link", { name: copy.archive.open })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    expect(screen.getByRole("link", { name: copy.archive.open })).toHaveAttribute("href", "/photo/id-a");
  });

  it("says so when the picture is not available", async () => {
    const user = userEvent.setup();
    render(<Page available={false} />);
    await user.click(screen.getByRole("button", { name: "Tile 1" }));
    expect(screen.getByText(copy.photo.unavailable)).toBeInTheDocument();
  });

  it("has no accessibility violations while open", async () => {
    await openFirst();
    expect(await axe(screen.getByRole("dialog"))).toHaveNoViolations();
  });
});

function touch(x: number, y: number) {
  return { clientX: x, clientY: y };
}

describe("ArchiveLightbox gestures", () => {
  const stage = () => shown().parentElement!;

  it("does nothing for a short swipe", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(200, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(170, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });

  it("moves one photograph for a long swipe left, and back for a long swipe right", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(250, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(50, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", urlOf(1));
    fireEvent.touchStart(stage(), { touches: [touch(50, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(250, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });

  it("does not wrap past the first photograph", async () => {
    await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(50, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(300, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });

  it("zooms with two fingers, never below 1x or above 4x, and does not swipe while zoomed", async () => {
    await openFirst();
    const pinch = (from: number, to: number) => {
      fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(100 + from, 100)] });
      fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(100 + to, 100)] });
    };
    pinch(100, 200);
    expect(shown().style.transform).toContain("scale(2)");
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    pinch(100, 5000);
    expect(shown().style.transform).toContain("scale(4)");
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    fireEvent.touchStart(stage(), { touches: [touch(250, 100)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(50, 100)], touches: [] });
    expect(shown()).toHaveAttribute("src", urlOf(0));
    pinch(100, 1);
    expect(shown().style.transform).toContain("scale(1)");
  });

  it("starts the next photograph at 1x", async () => {
    const { user } = await openFirst();
    fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(200, 100)] });
    fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(300, 100)] });
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    await user.keyboard("{ArrowRight}");
    expect(shown().style.transform).toContain("scale(1)");
  });
});

describe("ArchiveLightbox double tap", () => {
  const stage = () => shown().parentElement!;
  const tap = (x = 120, y = 120) => {
    fireEvent.touchStart(stage(), { touches: [touch(x, y)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(x, y)], touches: [] });
  };

  async function openWithLike() {
    const onLike = vi.fn();
    const user = userEvent.setup();
    render(<Page onLike={onLike} />);
    await user.click(screen.getByRole("button", { name: "Tile 1" }));
    return onLike;
  }

  it("likes the photograph on a quick double tap, once, and stays on the same photograph", async () => {
    const onLike = await openWithLike();
    tap();
    expect(onLike).not.toHaveBeenCalled();
    tap(130, 125);
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });

  it("starts afresh after a double tap, so a third tap is not a second like", async () => {
    const onLike = await openWithLike();
    tap();
    tap();
    tap();
    expect(onLike).toHaveBeenCalledTimes(1);
  });

  it("never counts a pinch, a swipe, or two taps far apart as a double tap", async () => {
    const onLike = await openWithLike();
    fireEvent.touchStart(stage(), { touches: [touch(100, 100), touch(200, 100)] });
    fireEvent.touchMove(stage(), { touches: [touch(100, 100), touch(210, 100)] });
    fireEvent.touchEnd(stage(), { touches: [], changedTouches: [touch(100, 100)] });
    tap(100, 100);
    expect(onLike).not.toHaveBeenCalled();
    tap(300, 300);
    expect(onLike).not.toHaveBeenCalled();
    fireEvent.touchStart(stage(), { touches: [touch(300, 300)] });
    fireEvent.touchEnd(stage(), { changedTouches: [touch(320, 300)], touches: [] });
    expect(onLike).not.toHaveBeenCalled();
  });

  it("does nothing on a double tap when the screen hands it no like, as on the family view", async () => {
    await openFirst();
    tap();
    tap();
    expect(shown()).toHaveAttribute("src", urlOf(0));
  });
});
