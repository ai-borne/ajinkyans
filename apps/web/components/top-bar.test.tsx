import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { PHOTO_LAYOUT_COOKIE } from "@/lib/photo-layout-cookie";
import { PHOTO_BAR } from "@/lib/photo-place";
import { TOP_BAR_HEIGHT } from "@/lib/top-bar-room";
import { axe } from "@/screen-test/axe";
import { barMember, underTopBar } from "@/screen-test/top-bar";
import { useOfferPhotoTools } from "@/view-models/use-photo-tools";

let pathname = "/archive";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ prefetch: vi.fn() }) }));

const { layouts, showAs } = copy.archive;
const button = (name: string) => screen.getByRole("button", { name });
const tools = () => screen.queryByRole("group", { name: copy.archive.tools });
const names = () => within(tools()!).getAllByRole("button").map((one) => one.getAttribute("aria-label"));
const bar = () => document.querySelector<HTMLElement>(`[${PHOTO_BAR}]`)!;

const onShare = vi.fn();
const onFilter = vi.fn();
function Page({ shown = true, filters = 0 }: { shown?: boolean; filters?: number }) {
  useOfferPhotoTools({ shown, filters, onShare, onFilter });
  return <p>photographs</p>;
}

function scrollTo(top: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: top });
  act(() => void window.dispatchEvent(new Event("scroll")));
}

beforeEach(() => {
  pathname = "/archive";
  scrollTo(0);
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 9000 });
});
afterEach(() => {
  document.cookie = `${PHOTO_LAYOUT_COOKIE}=; path=/; max-age=0`;
  vi.clearAllMocks();
});

describe("the photographs' buttons in the top bar", () => {
  it("are the other layout, Filter and Share, each with a name and room for a finger", async () => {
    const { container } = render(underTopBar(<Page />));
    expect(names()).toEqual([showAs(layouts.single), copy.archive.filter, copy.share.open]);
    for (const one of within(tools()!).getAllByRole("button")) expect(one).toHaveClass("touch-target");
    expect(within(screen.getByRole("banner")).getByRole("group", { name: copy.archive.tools })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("are in the server's own page, in the layout the member chose, and wait for the page before they do anything", () => {
    const html = document.createElement("div");
    html.innerHTML = renderToString(underTopBar(<Page />, "single"));
    const drawn = [...html.querySelectorAll("header button")];
    expect(drawn.map((one) => one.getAttribute("aria-label"))).toEqual([showAs(layouts.grid), copy.archive.filter, copy.share.open]);
    expect(drawn.map((one) => (one as HTMLButtonElement).disabled)).toEqual([false, true, true]);
  });

  it("hand a tap over to the page", async () => {
    const user = userEvent.setup();
    render(underTopBar(<Page />));
    await user.click(button(copy.share.open));
    await user.click(button(copy.archive.filter));
    expect([onShare.mock.calls.length, onFilter.mock.calls.length]).toEqual([1, 1]);
  });

  it("show the other layout after a tap, there and back", async () => {
    const user = userEvent.setup();
    render(underTopBar(<Page />));
    await user.click(button(showAs(layouts.single)));
    await user.click(button(showAs(layouts.grid)));
    expect(button(showAs(layouts.single))).toHaveFocus();
  });

  it("put a dot on Filter, and the number in its name, only while a filter is on", () => {
    const { rerender } = render(underTopBar(<Page filters={2} />));
    expect(button(copy.archive.filterActive(2)).querySelector("[data-filter-dot]")).not.toBeNull();
    rerender(underTopBar(<Page />));
    expect(button(copy.archive.filter).querySelector("[data-filter-dot]")).toBeNull();
  });

  it("leave Filter out on Me, which has nothing to filter", () => {
    pathname = "/me";
    render(underTopBar(<Page />));
    expect(names()).toEqual([showAs(layouts.single), copy.share.open]);
  });

  it("are gone where there are no photographs to lay out, and on every other screen", () => {
    const { unmount } = render(underTopBar(<Page shown={false} />));
    expect(tools()).toBeNull();
    unmount();
    pathname = "/settings";
    render(underTopBar(null));
    expect(tools()).toBeNull();
  });

  it("say which batch is shown, since the page keeps its title out of sight", () => {
    pathname = "/batch/1998";
    render(underTopBar(<Page />));
    expect(within(screen.getByRole("banner")).getByText(copy.batch.title(1998))).toBeInTheDocument();
    expect(barMember.passoutYear).not.toBe(1998);
  });
});

describe("the top bar as the page is scrolled", () => {
  it("hides on the way down and returns on the way up", () => {
    render(underTopBar(<Page />));
    scrollTo(400);
    expect(bar()).toHaveAttribute("data-away");
    scrollTo(380);
    expect(bar()).not.toHaveAttribute("data-away");
  });

  it("stays when the layout is changed, though the page itself moves to keep the member's place", async () => {
    render(underTopBar(<Page />));
    scrollTo(400);
    scrollTo(380);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 2400 });
    await userEvent.setup().click(button(showAs(layouts.single)));
    scrollTo(2400);
    expect(bar()).not.toHaveAttribute("data-away");
  });

  it("is back on the next screen", () => {
    const { rerender } = render(underTopBar(<Page />));
    scrollTo(400);
    pathname = "/me";
    rerender(underTopBar(<Page />));
    expect(bar()).not.toHaveAttribute("data-away");
  });

  it("goes by with the page, as before, where there are no photographs", () => {
    pathname = "/settings";
    render(underTopBar(null));
    scrollTo(400);
    expect(bar()).not.toHaveAttribute("data-away");
    expect(bar()).not.toHaveClass("top-bar");
  });
});

describe("the bar's own height", () => {
  it("is told to the page's styles, so that a message comes under the bar, and is taken back with it", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(73);
    const told = () => document.documentElement.style.getPropertyValue(TOP_BAR_HEIGHT);
    const { unmount } = render(underTopBar(<Page />));
    expect(told()).toBe("73px");
    unmount();
    expect(told()).toBe("");
  });
});
