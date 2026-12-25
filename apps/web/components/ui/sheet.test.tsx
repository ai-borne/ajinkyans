import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { useSheet } from "@/view-models/use-sheet";
import { Sheet } from "./sheet";

// The words a sheet shows are its caller's. These come from the content file like any screen's.
const title = copy.upload.title;
const body = copy.upload.privacy;

function Harness() {
  const sheet = useSheet();
  return (
    <>
      <button type="button" onClick={sheet.show}>
        {copy.profile.addPhotograph}
      </button>
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={title}>
        <p>{body}</p>
        <button type="button">{copy.profile.save}</button>
      </Sheet>
    </>
  );
}

beforeEach(() => window.history.replaceState(null, ""));

async function opened() {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: copy.profile.addPhotograph }));
  return { user, dialog: await screen.findByRole("dialog") };
}

describe("Sheet screen", () => {
  it("draws nothing until it is opened", () => {
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is a modal dialog named by its title", async () => {
    const { dialog } = await opened();
    expect(dialog.tagName).toBe("DIALOG");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName(title);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
  });

  it("has a close button named from the content file, and a handle that screen readers skip", async () => {
    const { user, dialog } = await opened();
    expect(dialog.querySelector("[data-sheet-handle]")).toHaveAttribute("aria-hidden", "true");
    await user.click(screen.getByRole("button", { name: copy.nav.closeSheet }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the focus inside while it is open, and gives it back to the opener when it closes", async () => {
    const { user, dialog } = await opened();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    for (let step = 0; step < 4; step += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: copy.profile.addPhotograph })).toHaveFocus();
  });

  it("closes when the dimmed page behind it is tapped, and not when the sheet itself is", async () => {
    const { user, dialog } = await opened();
    await user.click(screen.getByText(body));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(dialog.querySelector("[data-sheet-scrim]") as HTMLElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("slides up from the bottom edge on a phone, sits in the middle on a wide screen, and clears the home indicator", async () => {
    const { dialog } = await opened();
    const panel = dialog.querySelector("[data-sheet-panel]");
    expect(panel).toHaveClass("max-md:bottom-0", "md:top-1/2", "bg-sheet", "text-text");
    expect(dialog.querySelector("[data-sheet-body]")).toHaveClass("pb-sheet-safe");
    expect(dialog.querySelector("[data-sheet-scrim]")).toHaveClass("bg-scrim/60");
  });

  it("scrolls only what it is given, so its title and close button stay where they are", async () => {
    const { dialog } = await opened();
    const scrolls = [...dialog.querySelectorAll("*")].filter((element) => element.classList.contains("overflow-y-auto"));
    expect(scrolls).toEqual([dialog.querySelector("[data-sheet-body]")]);
    expect(scrolls[0], "a full sheet scrolls instead of squashing what it holds").toHaveClass("auto-rows-max");
    expect(scrolls[0]).toContainElement(screen.getByText(body));
    expect(scrolls[0]).not.toContainElement(screen.getByRole("heading", { name: title }));
    expect(scrolls[0]).not.toContainElement(screen.getByRole("button", { name: copy.nav.closeSheet }));
  });

  it("lets a keyboard reach the part that scrolls, straight after the close button, even when it holds only words", async () => {
    const { user } = await opened();
    await waitFor(() => expect(screen.getByRole("button", { name: copy.nav.closeSheet })).toHaveFocus());
    await user.tab();
    expect(screen.getByRole("region", { name: title })).toHaveFocus();
  });

  it("passes the accessibility check", async () => {
    const { dialog } = await opened();
    expect(await axe(dialog)).toHaveNoViolations();
  });
});
