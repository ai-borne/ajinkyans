import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { PHOTO_BAR } from "@/lib/photo-place";
import { axe } from "@/screen-test/axe";
import { ArchiveHeader, ArchiveHeaderOutline, FilterFace, ShareFace } from "./archive-header";
import { PhotoLayoutSwitch } from "./photo-layout-switch";
import { Button } from "./ui/button";

const bar = (container: HTMLElement) => container.querySelector(`[${PHOTO_BAR}]`);

describe("ArchiveHeader screen", () => {
  it("is the row that stays at the top of the screen, so the switch and the filters are always in reach", () => {
    const { container } = render(<ArchiveHeader title={copy.nav.feed}><Button>one</Button></ArchiveHeader>);
    expect(bar(container)).toHaveClass("photo-bar", "photo-bar-titled");
    expect(bar(container)).toContainElement(screen.getByRole("heading", { level: 1, name: copy.nav.feed }));
  });

  it("gives the title a line of its own on a phone, on every screen, so nothing hangs on how wide its letters are", () => {
    render(<ArchiveHeader title={copy.nav.feed}>{null}</ArchiveHeader>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("max-md:basis-full");
  });

  it("keeps whole names for a screen reader where a phone has room for less", async () => {
    const { container } = render(
      <ArchiveHeader title={copy.nav.feed}>
        <PhotoLayoutSwitch />
        <Button><ShareFace compact /></Button>
        <Button><FilterFace /></Button>
      </ArchiveHeader>,
    );
    for (const name of [copy.share.open, copy.archive.filter]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ArchiveHeaderOutline", () => {
  it("keeps the room of the switch and the buttons, unseen, unheard and out of the keyboard's way", () => {
    const { container } = render(<ArchiveHeaderOutline title={copy.nav.feed} />);
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.feed })).toBeInTheDocument();
    for (const words of [copy.archive.layouts.grid, copy.archive.layouts.single, copy.share.open, copy.archive.filter]) {
      expect(screen.getByText(words).closest("[aria-hidden='true']")).toHaveClass("invisible");
    }
    expect(container.querySelectorAll("button, input, a, [tabindex]")).toHaveLength(0);
  });

  it("keeps no room for a filter on Me, which has none", () => {
    render(<ArchiveHeaderOutline title={copy.profile.meTitle} filter={false} />);
    expect(screen.getByText(copy.share.open)).toBeInTheDocument();
    expect(screen.queryByText(copy.archive.filter)).not.toBeInTheDocument();
  });
});
