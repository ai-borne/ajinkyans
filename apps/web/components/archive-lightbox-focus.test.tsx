import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { freshPage, openDetails, openFirst } from "@/screen-test/viewer-page";

beforeEach(freshPage);

describe("ArchiveLightbox closing and focus", () => {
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

  it("closes from the close button", async () => {
    const { user } = await openFirst();
    await user.click(screen.getByRole("button", { name: copy.archive.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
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
    const last = screen.getByRole("button", { name: copy.archive.zoomIn });
    last.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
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

  it("lets the page scroll again when it goes away with its details still open, as when the photograph is removed or its page opened", async () => {
    const { user, unmount } = await openFirst();
    await openDetails(user);
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("keeps the page still when only its details close", async () => {
    const { user } = await openFirst();
    await openDetails(user);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: copy.photo.details })).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe("hidden");
  });
});
