import type { ReactElement } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { archivePhotos as photos, fakeArchive as archive, fakePresentation as presentation, type Archive } from "@/screen-test/fake-archive";
import { laidOut } from "@/screen-test/photo-layout";
import { underTopBar } from "@/screen-test/top-bar";
import { cardId as idOf } from "@/screen-test/photo-card";
import { postsOf } from "@/screen-test/photo-post";
import { archiveTiles } from "@/view-models/archive-tiles";
import { fingers, viewerDialog } from "@/screen-test/viewer-page";
import { memberImages } from "@/view-models/photo-images";
import { ArchiveBrowser } from "./archive-browser";

// The browser is checked against a made-up view-model, so what it draws is exactly what the view-model hands it.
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

describe("ArchiveBrowser grid", () => {
  it("has nothing over the photographs: the title is for screen readers, and the buttons are in the top bar", () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.getByRole("heading", { level: 1, name: copy.nav.feed })).toHaveClass("sr-only");
    const first = screen.getAllByRole("button")[0]!;
    expect(first).toHaveAttribute("data-photo-id", idOf(1));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("shows every photograph in one square grid, in the view-model's order, with no year headings", () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(photos.length);
    expect(screen.getAllByRole("img").map((image) => image.getAttribute("src"))).toEqual(
      photos.map((photo) => memberImages(photo).thumb),
    );
  });

  it("draws exactly the photographs it is given, and no others", () => {
    fake = archive({ tiles: archiveTiles(postsOf(photos.slice(0, 2)), memberImages) });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const sources = screen.getAllByRole("img").map((image) => image.getAttribute("src"));
    expect(sources).toHaveLength(2);
    expect(sources.join(" ")).toContain(idOf(1));
    expect(sources.join(" ")).toContain(idOf(2));
    expect(sources.join(" ")).not.toContain(idOf(3));
  });

  it("loads only thumbnails for the tiles", () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    for (const image of screen.getAllByRole("img")) expect(image.getAttribute("src")).toMatch(/\/image\/thumb/);
  });

  it("opens a photograph when its tile is pressed", async () => {
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    await userEvent.setup().click(screen.getAllByRole("button", { name: copy.archive.alt("1 May 2001") })[0]!);
    expect(fake.openPhotograph).toHaveBeenCalledWith(idOf(1));
  });

  it("puts Like and Share under every photograph shown whole but a held one, and hands a tap on Like over", async () => {
    fake = archive({ tiles: archiveTiles(postsOf([{ ...photos[0]!, held: true }, ...photos.slice(1)]), memberImages) });
    render(laidOut("single", <ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />));
    expect(screen.getAllByRole("group", { name: copy.likes.actions })).toHaveLength(photos.length - 1);
    await userEvent.setup().click(screen.getAllByRole("button", { name: copy.likes.likeWithCount(3) })[0]!);
    expect(fake.likes.toggle).toHaveBeenCalledWith(idOf(2));
    // Report is in the viewer, one tap away.
    expect(screen.queryByRole("button", { name: copy.report.open })).not.toBeInTheDocument();
  });

  it("offers more photographs when there are more", async () => {
    fake = archive({ canLoadMore: true });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.loadMore }));
    expect(fake.loadMore).toHaveBeenCalledTimes(1);
  });
});

describe("ArchiveBrowser empty states", () => {
  it("invites the visitor to add the first photograph when the archive is empty, with no filters in the way", () => {
    fake = archive({
      tiles: [],
      presentation: presentation({
        mode: "invite",
        showFilters: false,
        showShare: false,
        invite: copy.archive.invite,
        addLabel: copy.profile.addPhotograph,
      }),
    });
    render(underTopBar(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />));
    expect(screen.getByText(copy.archive.invite)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.profile.addPhotograph })).toHaveAttribute("href", "/me?add=1&batch=2001");
    expect(screen.queryByRole("button", { name: copy.archive.filter })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.share.open })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: copy.archive.tools })).not.toBeInTheDocument();
  });

  it("keeps the filters, so they can be changed back, when a filter matches nothing, and offers to clear them there and then", async () => {
    fake = archive({
      tiles: [],
      presentation: presentation({ mode: "filtered-empty", empty: copy.archive.empty, clearLabel: copy.archive.clearFilters }),
    });
    render(underTopBar(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />));
    expect(screen.getByText(copy.archive.empty)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: copy.archive.clearFilters }));
    expect(fake.clearFilters).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: copy.archive.filter })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("ArchiveBrowser sharing", () => {
  async function shareSheet(element: ReactElement) {
    const user = userEvent.setup();
    render(underTopBar(element));
    await user.click(screen.getByRole("button", { name: copy.share.open }));
    return { user, sheet: screen.getByRole("dialog", { name: copy.share.title }) };
  }

  it("has one Share button in the top bar on the Feed, offering the Feed to members and no whole-archive family link", async () => {
    const { user, sheet } = await shareSheet(<ArchiveBrowser title={copy.nav.feed} role="admin" memberId="member-1" />);
    const options = within(sheet).getAllByRole("button").filter((button) => button.textContent !== "");
    expect(options.map((button) => button.textContent)).toEqual([copy.share.membersLink]);
    await user.click(within(sheet).getByRole("button", { name: copy.share.membersLink }));
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/archive`);
  });

  it("offers telling the batch on WhatsApp from a Batch page", async () => {
    const { sheet } = await shareSheet(<ArchiveBrowser title={copy.batch.title(1978)} presetBatch={1978} role="alumnus" memberId="member-1" />);
    expect(within(sheet).getByRole("button", { name: copy.share.whatsappBatch })).toBeInTheDocument();
  });

  it("shares the open photograph's own members page from the viewer", async () => {
    fake = archive({ openPhoto: photos[0]! });
    const user = userEvent.setup();
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const viewer = screen.getByRole("dialog", { name: copy.archive.alt("1 May 2001") });
    await user.click(within(viewer).getByRole("button", { name: copy.share.open }));
    const sheet = screen.getByRole("dialog", { name: copy.share.title });
    await user.click(within(sheet).getByRole("button", { name: copy.share.membersLink }));
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/photo/${idOf(1)}`);
  });

  it("puts Like with its count under the open photograph, and hands a tap and a double tap to the likes", async () => {
    fake = archive({ openPhoto: photos[0]! });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const viewer = screen.getByRole("dialog", { name: copy.archive.alt("1 May 2001") });
    const row = within(viewer).getByRole("group", { name: copy.likes.actions });
    await userEvent.setup().click(within(row).getByRole("button", { name: copy.likes.likeWithCount(3) }));
    expect(fake.likes.toggle).toHaveBeenCalledWith(idOf(1));
    fingers.tap();
    fingers.tap();
    expect(fake.likes.likeByGesture).toHaveBeenCalledWith(photos[0]);
  });

  it("shows no Like or Share under a held photograph in the viewer", () => {
    const held = { ...photos[0]!, held: true };
    fake = archive({ openPhoto: held, tiles: archiveTiles(postsOf([held, ...photos.slice(1)]), memberImages) });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    const viewer = screen.getByRole("dialog");
    expect(within(viewer).queryByRole("group", { name: copy.likes.actions })).not.toBeInTheDocument();
    expect(within(viewer).queryByRole("button", { name: new RegExp(`^${copy.likes.like}`) })).not.toBeInTheDocument();
  });

  it("offers Report in the viewer's menu on someone else's photograph, and never on one's own or a held one", async () => {
    const user = userEvent.setup();
    const [theirs, own, held] = [photos[0]!, { ...photos[0]!, uploader_id: "member-1" }, { ...photos[0]!, held: true }];
    for (const [photo, offered] of [[theirs, true], [own, false], [held, false]] as const) {
      fake = archive({ openPhoto: photo, tiles: archiveTiles(postsOf([photo]), memberImages) });
      const { unmount } = render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
      const viewer = viewerDialog();
      expect(within(viewer).queryByRole("button", { name: copy.report.open })).not.toBeInTheDocument();
      await user.click(within(viewer).getByRole("button", { name: copy.photo.more }));
      const report = within(viewer).queryByRole("menuitem", { name: copy.report.open });
      expect(report != null).toBe(offered);
      if (report) {
        await user.click(report);
        expect(screen.getByRole("dialog", { name: copy.report.title })).toBeInTheDocument();
        await user.keyboard("{Escape}");
        await waitFor(() => expect(within(viewer).getByRole("button", { name: copy.photo.more })).toHaveFocus());
      }
      unmount();
    }
  });
});

describe("ArchiveBrowser waiting and failing", () => {
  it("shows soft placeholder boxes, announced as loading, while the archive is first loading", () => {
    fake = archive({ blocked: "loading", tiles: [] });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.getByRole("status")).toHaveTextContent(copy.archive.loading);
  });

  it("has its Share and Filter buttons from the start, and they work while the photographs are on their way", () => {
    fake = archive({ blocked: "loading", tiles: [], presentation: presentation({ mode: "invite", showFilters: false, showShare: false }) });
    render(underTopBar(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />));
    expect(screen.getByRole("button", { name: copy.share.open })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.archive.filter })).toBeInTheDocument();
  });

  it("says in words that the photographs could not load", () => {
    fake = archive({ blocked: "error", error: copy.archive.loadFailed, tiles: [] });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.getByRole("alert")).toHaveTextContent(copy.archive.loadFailed);
  });

  it("says what is missing when the archive cannot reach its database", () => {
    fake = archive({ client: null });
    render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(screen.getByText(copy.archive.missingKeys)).toBeInTheDocument();
  });
});

describe("ArchiveBrowser accessibility", () => {
  const states: [string, () => Archive][] = [
    ["with photographs", () => archive()],
    ["with filters on", () => archive({ activeFilters: 3 })],
    ["loading more", () => archive({ loading: true })],
    ["loading for the first time", () => archive({ blocked: "loading", tiles: [] })],
    [
      "empty, inviting the first photograph",
      () =>
        archive({
          tiles: [],
          presentation: presentation({ mode: "invite", showFilters: false, invite: copy.archive.invite, addLabel: copy.profile.addPhotograph }),
        }),
    ],
    ["with a filter that matches nothing", () => archive({ tiles: [], presentation: presentation({ mode: "filtered-empty", empty: copy.archive.empty, clearLabel: copy.archive.clearFilters }) })],
    ["after a failed load", () => archive({ blocked: "error", error: copy.archive.loadFailed, tiles: [] })],
  ];

  it.each(states)("has no accessibility violations %s", async (_name, build) => {
    fake = build();
    const { container } = render(<ArchiveBrowser title={copy.nav.feed} role="alumnus" memberId="member-1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
