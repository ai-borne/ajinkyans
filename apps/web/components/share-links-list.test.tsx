import { render, screen, within } from "@testing-library/react";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { useShareLinks } from "@/view-models/use-share-links";
import { ShareLinksList } from "./share-links-list";

vi.mock("@/view-models/use-share-links", () => ({ useShareLinks: vi.fn() }));

const revoke = vi.fn(() => Promise.resolve());
const first = { id: "00000000-0000-4000-8000-0000000010a1", name: copy.shared.linkName(1998), ends: copy.shared.ends("23 Dec 2026, 10:00") };
const second = { id: "00000000-0000-4000-8000-0000000010a2", name: copy.shared.linkName(2004), ends: copy.shared.ends("22 Dec 2026, 08:30") };

function showing(over: Partial<ReturnType<typeof useShareLinks>> = {}) {
  vi.mocked(useShareLinks).mockReturnValue({ loading: false, failed: false, links: [], busyId: null, revoke, ...over });
  return render(<ShareLinksList />);
}

describe("ShareLinksList screen", () => {
  it("explains what a family link opens and for how long, from the content file", () => {
    showing();
    expect(screen.getByText(copy.shared.linksLede(SHARE_LINK_HOURS))).toBeInTheDocument();
    expect(screen.getByText(copy.shared.linksEmpty)).toBeInTheDocument();
  });

  it("says it is loading, or that the list could not be read, from the content file", () => {
    const view = showing({ loading: true });
    expect(screen.getByRole("status")).toHaveTextContent(copy.shared.loading);
    view.unmount();
    showing({ failed: true });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.shared.loadFailed);
  });

  it("lists each link by its batch and when it ends, with a Revoke that names it, handing the tap over by id", async () => {
    showing({ links: [first, second] });
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]!).getByText(first.name)).toBeInTheDocument();
    expect(within(items[0]!).getByText(first.ends)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: copy.shared.revokeNamed(first.name) });
    expect(button).toHaveTextContent(copy.shared.revoke);
    expect(button).toHaveClass("touch-target");
    await userEvent.setup().click(button);
    expect(revoke).toHaveBeenCalledWith(first.id);
  });

  it("cannot revoke the same link twice while one is on its way", () => {
    showing({ links: [first, second], busyId: first.id });
    expect(screen.getByRole("button", { name: copy.shared.revokeNamed(first.name) })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.shared.revokeNamed(second.name) })).toBeEnabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = showing({ links: [first, second] });
    expect(await axe(container)).toHaveNoViolations();
  });
});
