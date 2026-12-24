import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ArchiveEmpty } from "./archive-empty";

describe("ArchiveEmpty screen", () => {
  it("says there are no photographs yet and offers the way to add one, in the words from the content file", () => {
    render(<ArchiveEmpty sentence={copy.archive.invite} action={copy.profile.addPhotograph} href="/upload?batch=2001" />);
    expect(screen.getByText(copy.archive.invite)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveAttribute("href", "/upload?batch=2001");
  });

  it("gives the way to add a photograph a target big enough for a thumb", () => {
    render(<ArchiveEmpty sentence={copy.archive.invite} action={copy.profile.addPhotograph} href="/upload" />);
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveClass("touch-target");
  });

  it("offers to clear a filter that matches nothing, as a button, since that leads nowhere else", async () => {
    const onAction = vi.fn();
    render(<ArchiveEmpty sentence={copy.archive.empty} action={copy.archive.clearFilters} onAction={onAction} />);
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.clearFilters }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows only the sentence when no action is given, as on Me", () => {
    render(<ArchiveEmpty sentence={copy.archive.empty} />);
    expect(screen.getByText(copy.archive.empty)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("is styled with the design tokens, not the old palette names", () => {
    const { container } = render(<ArchiveEmpty sentence={copy.archive.invite} action={copy.profile.addPhotograph} href="/upload" />);
    expect(container.innerHTML).not.toMatch(/cream-|maroon-|\bink-\d/);
    expect(screen.getByText(copy.archive.invite)).toHaveClass("text-text");
  });

  it("has no accessibility violations, with the action or without it", async () => {
    const withAction = render(<ArchiveEmpty sentence={copy.archive.invite} action={copy.profile.addPhotograph} href="/upload" />);
    expect(await axe(withAction.container)).toHaveNoViolations();
    withAction.unmount();
    const without = render(<ArchiveEmpty sentence={copy.archive.empty} />);
    expect(await axe(without.container)).toHaveNoViolations();
  });
});
