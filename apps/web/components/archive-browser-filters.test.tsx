import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeArchive as archive, fakePresentation as presentation, type Archive } from "@/screen-test/fake-archive";
import { ArchiveBrowser } from "./archive-browser";

// The Filter sheet is checked against a made-up view-model, so what it draws is exactly what the view-model hands it.
let fake: Archive;
vi.mock("@/view-models/use-archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/view-models/use-archive")>()),
  useArchive: () => fake,
}));

beforeEach(() => {
  window.history.replaceState(null, "");
  fake = archive();
});
afterEach(() => vi.restoreAllMocks());

const filterButton = () => screen.getByRole("button", { name: copy.archive.filter });
const sheet = () => screen.getByRole("dialog", { name: copy.archive.filtersTitle });

async function openSheet() {
  const user = userEvent.setup();
  render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
  await user.click(filterButton());
  return user;
}

describe("ArchiveBrowser Filter button", () => {
  it("sits in the page's header, beside the title", () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const heading = screen.getByRole("heading", { level: 1, name: copy.nav.feed });
    expect(heading.parentElement).toContainElement(filterButton());
  });

  it("shows how many filters are on, in its name and on the button", () => {
    fake = archive({ activeFilters: 2 });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const button = screen.getByRole("button", { name: copy.archive.filterActive(2) });
    expect(button).toHaveTextContent("2");
  });

  it("leaves out the old 'Your batch' and 'All years' switch: the Feed is every year", () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.queryByRole("button", { name: /your batch|all years/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("is not offered while the archive is empty", () => {
    fake = archive({ tiles: [], presentation: presentation({ mode: "invite", showFilters: false, invite: copy.archive.invite, addLabel: copy.profile.addPhotograph }) });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.queryByRole("button", { name: copy.archive.filter })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.feed })).toBeInTheDocument();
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
    const screenNow = () => <ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />;
    const { rerender } = render(screenNow());
    await userEvent.setup().click(filterButton());
    fake = archive({ blocked: "loading", tiles: [], activeFilters: 1, decade: "1990" });
    rerender(screenNow());
    expect(within(sheet()).getByRole("combobox", { name: copy.archive.decade })).toHaveValue("1990");
  });

  it("clears every filter at once", async () => {
    fake = archive({ activeFilters: 1, decade: "1990" });
    const user = userEvent.setup();
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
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
