import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { ViewerPage, viewerUrl } from "@/screen-test/viewer-page";

beforeEach(() => {
  window.history.replaceState(null, "");
  document.body.style.overflow = "";
  vi.stubGlobal("Image", class { decoding = ""; src = ""; });
});
afterEach(() => vi.unstubAllGlobals());

async function openDetails(actions?: React.ReactNode) {
  const user = userEvent.setup();
  render(<ViewerPage actions={actions} />);
  await user.click(screen.getByRole("button", { name: "Tile 1" }));
  await user.click(screen.getByRole("button", { name: copy.photo.details }));
  return { user, sheet: () => screen.getByRole("dialog", { name: copy.photo.details }) };
}

const viewer = () => screen.queryByRole("dialog", { name: /Photograph/ });
const shown = () => screen.getByRole("img", { name: /Photograph/ });

describe("PhotoDetailsSheet from the viewer", () => {
  it("shows the date in words, the tagged names in order and who added it, each with its label", async () => {
    const { sheet } = await openDetails();
    const labels = copy.photo.detailLabels;
    const terms = within(sheet()).getAllByRole("term").map((term) => term.textContent);
    expect(terms).toEqual([labels.taken, labels.batch, labels.house, labels.occasion, labels.tagged, labels.uploadedBy]);
    expect(sheet()).toHaveTextContent("21 Jun 1997");
    expect(sheet()).toHaveTextContent("Asha, Vikram");
    expect(sheet()).toHaveTextContent("Meera");
    expect(sheet()).not.toHaveTextContent("1001");
  });

  it("closes with the back button and leaves the viewer open on the same photograph, with the focus back on Details", async () => {
    await openDetails();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: copy.photo.details })).not.toBeInTheDocument());
    expect(viewer()).toBeInTheDocument();
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    expect(screen.getByRole("button", { name: copy.photo.details })).toHaveFocus();
  });

  it("closes on Escape without closing the viewer behind it", async () => {
    const { user } = await openDetails();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: copy.photo.details })).not.toBeInTheDocument());
    expect(viewer()).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(viewer()).not.toBeInTheDocument());
  });

  it("does not move to another photograph with the arrow keys while it is open", async () => {
    const { user, sheet } = await openDetails();
    await user.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    expect(sheet()).toHaveTextContent("21 Jun 1997");
  });

  it("keeps Tab inside the sheet while it is open", async () => {
    const { user, sheet } = await openDetails(<button type="button">Extra action</button>);
    for (let press = 0; press < 8; press += 1) {
      await user.tab();
      expect(sheet().contains(document.activeElement)).toBe(true);
    }
  });

  it("shows the actions it is given under the details, and the link to the photograph's own page", async () => {
    const { sheet } = await openDetails(<button type="button">Extra action</button>);
    expect(within(sheet()).getByRole("button", { name: "Extra action" })).toBeInTheDocument();
    expect(within(sheet()).getByRole("link", { name: copy.archive.open })).toHaveAttribute("href", "/photo/id-a");
  });

  it("has no accessibility violations", async () => {
    const { sheet } = await openDetails();
    expect(await axe(sheet())).toHaveNoViolations();
  });
});
