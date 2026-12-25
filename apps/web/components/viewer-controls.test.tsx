import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { DOUBLE_TAP_MS } from "@/lib/viewer-gestures";
import { axe } from "@/screen-test/axe";
import { fingers, freshPage, openFirst, shown, viewerDialog, viewerUrl, zoomed } from "@/screen-test/viewer-page";

beforeEach(freshPage);
afterEach(() => {
  vi.restoreAllMocks();
});

const button = (name: string) => screen.getByRole("button", { name });
const more = () => button(copy.photo.more);
const controls = () => viewerDialog().querySelector<HTMLElement>("[data-viewer-controls]")!;
const names = () => within(viewerDialog()).getAllByRole("button").map((one) => one.getAttribute("aria-label") ?? one.textContent);

/** A tap, and the wait after it in which it could still have become a double tap. */
async function tapOnce() {
  fingers.tap();
  await act(() => new Promise((done) => setTimeout(done, DOUBLE_TAP_MS + 20)));
}

describe("the viewer's controls", () => {
  it("are close, which photograph of the post it is, and the menu at the top; the rest after them, in the order they are read", async () => {
    await openFirst({ actionRow: <button type="button">Like</button> });
    expect(names()).toEqual([
      copy.archive.close,
      copy.photo.more,
      copy.archive.previous,
      copy.archive.next,
      copy.archive.zoomOut,
      copy.archive.zoomIn,
      "Like",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(copy.post.place(1, 3));
  });

  it("say which photograph it is as the member moves on", async () => {
    const { user } = await openFirst();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent(copy.post.place(2, 3));
  });

  it("say the photograph's own name as well, which is all there is to say of a post with only one", async () => {
    const { user } = await openFirst({ place: null });
    const said = () => viewerDialog().querySelector('[aria-live="polite"]');
    expect(said()).toHaveTextContent("Photograph 1");
    await user.keyboard("{ArrowRight}");
    expect(said()).toHaveTextContent("Photograph 2");
  });

  it("are plain icons with no box round them, each with room for a finger", async () => {
    await openFirst();
    for (const one of within(viewerDialog()).getAllByRole("button")) {
      expect(one).toHaveClass("touch-target");
      expect(one.className.split(" ").filter((name) => name.startsWith("border"))).toEqual([]);
    }
  });

  it("all go with one tap on the photograph and come back with the next, still there for a screen reader", async () => {
    await openFirst();
    expect(viewerDialog()).toHaveAttribute("data-controls", "shown");
    await tapOnce();
    expect(viewerDialog()).toHaveAttribute("data-controls", "hidden");
    expect(controls()).toHaveClass("opacity-0");
    expect(button(copy.archive.close)).toBeInTheDocument();
    await tapOnce();
    expect(viewerDialog()).toHaveAttribute("data-controls", "shown");
    expect(controls()).not.toHaveClass("opacity-0");
  });

  it("stay away from one photograph to the next", async () => {
    await openFirst();
    await tapOnce();
    fingers.swipe([250, 100], [50, 100]);
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
    expect(viewerDialog()).toHaveAttribute("data-controls", "hidden");
  });

  it("come back when the keyboard reaches one of them", async () => {
    const { user } = await openFirst();
    await tapOnce();
    await user.tab();
    expect(button(copy.archive.close)).toHaveFocus();
    expect(viewerDialog()).toHaveAttribute("data-controls", "shown");
  });

  it("have no accessibility violations, with the menu open or closed", async () => {
    const { user } = await openFirst({ caption: "The relay team" });
    expect(await axe(viewerDialog())).toHaveNoViolations();
    await user.click(more());
    expect(await axe(viewerDialog())).toHaveNoViolations();
  });
});

describe("the viewer's menu", () => {
  const items = () => screen.queryAllByRole("menuitem").map((item) => item.textContent);

  it("is the only way to Details, which has no second button beside Like and Share", async () => {
    const { user } = await openFirst({ actionRow: <button type="button">Like</button> });
    expect(screen.queryByText(copy.photo.details)).not.toBeInTheDocument();
    await user.click(more());
    expect(screen.getAllByText(copy.photo.details)).toHaveLength(1);
  });

  it("holds Details, and Report where the screen gives one", async () => {
    const { user } = await openFirst();
    expect(more()).toHaveAttribute("aria-expanded", "false");
    await user.click(more());
    expect(more()).toHaveAttribute("aria-expanded", "true");
    expect(items()).toEqual([copy.photo.details]);
    await user.click(screen.getByRole("menuitem", { name: copy.photo.details }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: copy.photo.details })).toBeInTheDocument();
  });

  it("starts a report, and the focus comes back to the menu's button once a sheet it opened has closed", async () => {
    const onReport = vi.fn();
    const { user } = await openFirst({ withReport: (menu) => menu(onReport) });
    await user.click(more());
    expect(items()).toEqual([copy.photo.details, copy.report.open]);
    await user.click(screen.getByRole("menuitem", { name: copy.report.open }));
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(more()).toHaveFocus();
    await user.click(more());
    await user.click(screen.getByRole("menuitem", { name: copy.photo.details }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: copy.photo.details })).not.toBeInTheDocument());
    expect(more()).toHaveFocus();
  });

  it("takes the arrow keys for itself, and Escape closes it before the viewer", async () => {
    const { user } = await openFirst({ withReport: (menu) => menu(vi.fn()) });
    await user.click(more());
    const [details, report] = screen.getAllByRole("menuitem");
    expect(details).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(report).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(details).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(report).toHaveFocus();
    await user.keyboard("{ArrowRight}{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(more()).toHaveFocus();
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closes when the member goes on with Tab, or presses anywhere else, which does nothing more", async () => {
    const { user } = await openFirst();
    await user.click(more());
    await user.tab();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button(copy.archive.previous)).not.toHaveFocus();
    expect(viewerDialog().contains(document.activeElement)).toBe(true);
    await user.click(more());
    fireEvent.pointerDown(document.querySelector("[data-menu-backdrop]")!);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(viewerDialog()).toHaveAttribute("data-controls", "shown");
  });
});

describe("the words under the photograph", () => {
  /** What the browser would say of a caption that needs more than its two lines, which jsdom never lays out. */
  function captionIsLong(long: boolean) {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(long ? 120 : 48);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(48);
  }

  it("are who posted it and the batch, then the caption", async () => {
    captionIsLong(false);
    await openFirst({ byline: "Meera · 1998", caption: "The relay team" });
    const words = [screen.getByText("Meera · 1998"), screen.getByText("The relay team")] as const;
    expect(words[0].compareDocumentPosition(words[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It all fits, so there is nothing to open.
    expect(words[1].closest("button")).toBeNull();
  });

  it("keep a long caption to two lines until it is tapped, and again when tapped once more", async () => {
    captionIsLong(true);
    const { user } = await openFirst({ caption: "A long story" });
    const caption = button("A long story");
    expect(caption).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("A long story")).toHaveClass("line-clamp-2");
    await user.click(caption);
    expect(caption).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("A long story")).not.toHaveClass("line-clamp-2");
    await user.click(caption);
    expect(screen.getByText("A long story")).toHaveClass("line-clamp-2");
  });

  it("leave no empty line where there are none", async () => {
    await openFirst({ byline: "", caption: null });
    // The photograph's name is said and not shown, so it takes no line.
    expect(viewerDialog().querySelectorAll("p:not(.sr-only)")).toHaveLength(1);
  });
});

describe("a zoomed photograph and the keyboard", () => {
  it("leaves the arrow keys to the menu while that is open", async () => {
    const { user } = await openFirst({ withReport: (menu) => menu(vi.fn()) });
    await user.click(button(copy.archive.zoomIn));
    const before = zoomed();
    await user.click(more());
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: copy.report.open })).toHaveFocus();
    expect(zoomed()).toBe(before);
  });

  it("moves with the arrow keys and stays open, and they go on to the next one once it is zoomed out", async () => {
    const { user } = await openFirst();
    await user.click(button(copy.archive.zoomIn));
    await user.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", viewerUrl(0));
    await user.click(button(copy.archive.zoomOut));
    await user.keyboard("{ArrowRight}");
    expect(shown()).toHaveAttribute("src", viewerUrl(1));
  });
});
