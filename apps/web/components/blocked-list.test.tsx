import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { useBlockedMembers } from "@/view-models/use-blocked-members";
import { BlockedList } from "./blocked-list";

vi.mock("@/view-models/use-blocked-members", () => ({ useBlockedMembers: vi.fn() }));

const unblock = vi.fn(() => Promise.resolve());
const meera = { id: "22222222-2222-4222-8222-222222222222", name: "Meera" };
const unnamed = { id: "33333333-3333-4333-8333-333333333333", name: copy.block.unnamed };

function showing(over: Partial<ReturnType<typeof useBlockedMembers>> = {}) {
  vi.mocked(useBlockedMembers).mockReturnValue({ loading: false, failed: false, members: [], busyId: null, unblock, ...over });
  return render(<BlockedList />);
}

describe("BlockedList screen", () => {
  it("says it is loading, from the content file", () => {
    showing({ loading: true });
    expect(screen.getByRole("status")).toHaveTextContent(copy.block.loading);
  });

  it("says when the list could not be read, from the content file", () => {
    showing({ failed: true });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.block.loadFailed);
  });

  it("says when nobody is blocked, under the content file's note that blocks are private", () => {
    showing();
    expect(screen.getByText(copy.block.empty)).toBeInTheDocument();
    expect(screen.getByText(copy.block.listLede)).toBeInTheDocument();
  });

  it("lists each blocked member by name with an Unblock that names them, and hands the tap over by id", async () => {
    showing({ members: [meera, unnamed] });
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => within(item).getByText((_, node) => node?.tagName === "SPAN").textContent)).toEqual(["Meera", copy.block.unnamed]);
    const button = screen.getByRole("button", { name: copy.block.unblockNamed("Meera") });
    expect(button).toHaveTextContent(copy.block.unblock);
    await userEvent.setup().click(button);
    expect(unblock).toHaveBeenCalledWith(meera.id);
  });

  it("cannot unblock the same member twice while one is on its way", () => {
    showing({ members: [meera, unnamed], busyId: meera.id });
    expect(screen.getByRole("button", { name: copy.block.unblockNamed("Meera") })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.block.unblockNamed(copy.block.unnamed) })).toBeEnabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = showing({ members: [meera, unnamed] });
    expect(await axe(container)).toHaveNoViolations();
  });
});
