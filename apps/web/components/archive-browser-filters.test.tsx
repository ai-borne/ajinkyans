import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeArchive as archive, fakePresentation as presentation, type Archive } from "@/screen-test/fake-archive";
import { underTopBar } from "@/screen-test/top-bar";
import { ArchiveBrowser } from "./archive-browser";

// The Filter sheet is checked against a made-up view-model, so what it draws is exactly what the view-model hands it.
let fake: Archive;
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), useRouter: () => ({ prefetch: vi.fn() }) }));
vi.mock("@/view-models/use-archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/view-models/use-archive")>()),
  useArchive: () => fake,
}));

beforeEach(() => {
  window.history.replaceState(null, "", "/archive");
  fake = archive();
});
afterEach(() => vi.restoreAllMocks());

const feed = () => underTopBar(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
const filterButton = () => screen.getByRole("button", { name: copy.archive.filter });
const sheet = () => screen.getByRole("dialog", { name: copy.archive.filtersTitle });

async function openSheet() {
  const user = userEvent.setup();
  render(feed());
  await user.click(filterButton());
  return user;
}

describe("ArchiveBrowser Filter button", () => {
  it("sits in the top bar, and not over the photographs", () => {
    render(feed());
    expect(screen.getByRole("banner")).toContainElement(filterButton());
  });

  it("says in its name how many filters are on", () => {
    fake = archive({ activeFilters: 2 });
    render(feed());
    expect(screen.getByRole("button", { name: copy.archive.filterActive(2) })).toBeInTheDocument();
  });

  it("leaves out the old 'Your batch' and 'All years' switch: the Feed is every year", () => {
    render(feed());
    expect(screen.queryByRole("button", { name: /your batch|all years/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is not offered while the archive is empty", () => {
    fake = archive({ tiles: [], presentation: presentation({ mode: "invite", showFilters: false, invite: copy.archive.invite, addLabel: copy.profile.addPhotograph }) });
    render(feed());
    expect(screen.queryByRole("button", { name: copy.archive.filter })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.feed })).toBeInTheDocument();
  });
});

describe("ArchiveBrowser filters that are on", () => {
  const chips = () => screen.queryByRole("list", { name: copy.archive.filtersOn });

  it("are one row of words over the photographs, each taken off with a tap", async () => {
    const [decade, house] = [vi.fn(), vi.fn()];
    fake = archive({ activeFilters: 2, chips: [{ field: "decade", label: "1990s", onRemove: decade }, { field: "house", label: "Karve", onRemove: house }] });
    render(feed());
    const buttons = within(chips()!).getAllByRole("button");
    expect(buttons.map((one) => one.textContent)).toEqual(["1990s", "Karve"]);
    for (const one of buttons) expect(one).toHaveClass("touch-target");
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.removeFilter("Karve") }));
    expect([decade.mock.calls.length, house.mock.calls.length]).toEqual([0, 1]);
    expect(await axe(chips()!)).toHaveNoViolations();
  });

  it("stay in sight when they match nothing, so the one in the way can go", () => {
    fake = archive({
      tiles: [],
      chips: [{ field: "house", label: "Karve", onRemove: vi.fn() }],
      presentation: presentation({ mode: "filtered-empty", empty: copy.archive.empty, clearLabel: copy.archive.clearFilters }),
    });
    render(feed());
    expect(chips()).toBeInTheDocument();
  });

  it("leave no row behind when there are none", () => {
    render(feed());
    expect(chips()).toBeNull();
  });
});

describe("ArchiveBrowser Filter sheet", () => {
  it("opens with the decade, house, occasion and school number filters", async () => {
    await openSheet();
    expect(within(sheet()).getByRole("combobox", { name: copy.archive.decade })).toBeInTheDocument();
    expect(within(sheet()).getByRole("combobox", { name: copy.archive.house })).toBeInTheDocument();
    expect(within(sheet()).getByRole("combobox", { name: copy.archive.occasion })).toBeInTheDocument();
    expect(within(sheet()).getByRole("textbox", { name: copy.archive.schoolNumber })).toBeInTheDocument();
  });

  it("applies each choice through the view-model", async () => {
    const user = await openSheet();
    await user.selectOptions(within(sheet()).getByRole("combobox", { name: copy.archive.decade }), "1990");
    expect(fake.setDecade).toHaveBeenCalledWith("1990");
    await user.selectOptions(within(sheet()).getByRole("combobox", { name: copy.archive.house }), "karve");
    expect(fake.setHouse).toHaveBeenCalledWith("karve");
    await user.type(within(sheet()).getByRole("textbox", { name: copy.archive.schoolNumber }), "7");
    expect(fake.setSchoolNumber).toHaveBeenCalledWith("7");
  });

  it("stays open while a choice is being read, so a member can make the next one", async () => {
    const { rerender } = render(feed());
    await userEvent.setup().click(filterButton());
    fake = archive({ blocked: "loading", tiles: [], activeFilters: 1, decade: "1990" });
    rerender(feed());
    expect(within(sheet()).getByRole("combobox", { name: copy.archive.decade })).toHaveValue("1990");
  });

  it("clears every filter at once", async () => {
    fake = archive({ activeFilters: 1, decade: "1990" });
    const user = userEvent.setup();
    render(feed());
    await user.click(screen.getByRole("button", { name: copy.archive.filterActive(1) }));
    await user.click(within(sheet()).getByRole("button", { name: copy.archive.clearFilters }));
    expect(fake.clearFilters).toHaveBeenCalledTimes(1);
  });

  it("does not offer to clear when no filter is on", async () => {
    await openSheet();
    expect(within(sheet()).getByRole("button", { name: copy.archive.clearFilters })).toBeDisabled();
  });

  it("closes to show the photographs", async () => {
    const user = await openSheet();
    await user.click(within(sheet()).getByRole("button", { name: copy.archive.showPhotographs }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(filterButton()).toHaveFocus();
  });

  it("shares the width between its two buttons on a phone, and gives each a row of its own when a word no longer fits", async () => {
    await openSheet();
    const [clear, show] = [copy.archive.clearFilters, copy.archive.showPhotographs].map((name) => within(sheet()).getByRole("button", { name }));
    expect(clear!.parentElement).toBe(show!.parentElement);
    expect(clear!.parentElement).toHaveClass("flex-wrap", "max-md:*:grow", "max-md:*:min-w-min");
  });

  it("has no accessibility violations while open", async () => {
    await openSheet();
    expect(await axe(sheet())).toHaveNoViolations();
  });
});
