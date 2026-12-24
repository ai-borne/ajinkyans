import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

  it("shows only the sentence when no action is given, as for a filter that matches nothing", () => {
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
