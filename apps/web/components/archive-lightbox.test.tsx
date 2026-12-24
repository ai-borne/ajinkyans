import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ViewerPage, freshPage, openFirst, shown, viewerUrl } from "@/screen-test/viewer-page";
import { ShareButton } from "./share-button";

beforeEach(freshPage);

describe("ArchiveLightbox screen", () => {
  it("fills the screen with the near-black viewer colour and shows the large picture from its versioned address", async () => {
    await openFirst();
    const dialog = screen.getByRole("dialog", { name: "Photograph 1" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("fixed", "inset-0", "bg-viewer", "text-on-viewer");
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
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
    render(<ViewerPage actionRow={<ShareButton context={{ kind: "photo", photoId: "7d3f5a52-0c2e-4f6e-9a55-000000000001", updatedAt: null }} role="alumnus" tone="viewer" />} />);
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
    expect(screen.queryByRole("button", { name: new RegExp(`^${copy.likes.like}`) })).not.toBeInTheDocument();
  });

  it("shows no raw ISO date anywhere in the viewer, with the details open or closed", async () => {
    const { user } = await openFirst();
    const iso = /\d{4}-\d{2}-\d{2}/;
    const everything = () => [document.body.innerHTML, ...[...document.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label"))].join(" ");
    expect(everything()).not.toMatch(iso);
    await user.click(screen.getByRole("button", { name: copy.photo.details }));
    expect(everything()).not.toMatch(iso);
  });

  it("moves with the arrow keys and stops at the first and the last photograph", async () => {
    const { user } = await openFirst();
    await user.keyboard("{ArrowLeft}");
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    await user.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(shown()).toHaveAttribute("src", viewerUrl(2));
    expect(screen.getByRole("button", { name: copy.archive.next })).toBeDisabled();
  });

  it("moves with the previous and next buttons", async () => {
    const { user } = await openFirst();
    expect(screen.getByRole("button", { name: copy.archive.previous })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: copy.archive.next }));
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    await user.click(screen.getByRole("button", { name: copy.archive.previous }));
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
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
    render(<ViewerPage available={false} />);
    await user.click(screen.getByRole("button", { name: "Tile 1" }));
    expect(within(document.querySelector<HTMLElement>("[data-viewer-photo]:not([aria-hidden])")!).getByText(copy.photo.unavailable)).toBeInTheDocument();
  });

  it("has no accessibility violations while open", async () => {
    await openFirst();
    expect(await axe(screen.getByRole("dialog"))).toHaveNoViolations();
  });
});
