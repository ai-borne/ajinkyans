import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedImagePath, photoImagePath, photoVersion, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { GRID_GAP, squareGrid } from "@/lib/square-grid";
import { axe } from "@/screen-test/axe";
import { galleryProps, galleryView as gallery, screenWidth } from "@/screen-test/gallery-view";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { sharedImages, memberImages } from "@/view-models/photo-images";
import { PhotographGallery } from "./photograph-gallery";

const idA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const idB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";

function card(id: string, version: string | null, size: { width: number | null; height: number | null } = { width: null, height: null }): PhotoCard {
  return photoCard(id, { updated_at: version, ...size });
}

const view = (props: Partial<React.ComponentProps<typeof PhotographGallery>>) => <PhotographGallery {...galleryProps([], memberImages, props)} />;
const photos = [card(idA, updatedAt), card(idB, changedAt)];
const sized = Array.from({ length: 8 }, (_, n) => card(cardId(n + 10), updatedAt, { width: 4000, height: 3000 }));
const list = () => screen.getByRole("list");
const items = () => screen.getAllByRole("listitem");

beforeEach(() => screenWidth(390));
afterEach(() => vi.restoreAllMocks());

const sources = [
  ["a member's archive", memberImages, photoImagePath],
  ["the family link", sharedImages, sharedImagePath],
] as const;

describe.each(sources)("PhotographGallery on %s", (_name, imagesFor, pathFor) => {
  it("loads every tile from its own versioned thumbnail address, and never from the original", () => {
    render(gallery(photos, imagesFor));
    const images = screen.getAllByRole("img");
    expect(images.map((image) => image.getAttribute("src"))).toEqual([
      pathFor(idA, "thumb", photoVersion(updatedAt)),
      pathFor(idB, "thumb", photoVersion(changedAt)),
    ]);
    for (const image of images) expect(image.getAttribute("src")).not.toMatch(/master|display/);
  });

  it("gives a photograph whose files changed a new tile address, and leaves the other tile alone", () => {
    const { rerender } = render(gallery(photos, imagesFor));
    const before = screen.getAllByRole("img").map((image) => image.getAttribute("src"));
    rerender(gallery([card(idA, changedAt), photos[1]!], imagesFor));
    const after = screen.getAllByRole("img").map((image) => image.getAttribute("src"));
    expect(after[0]).not.toBe(before[0]);
    expect(after[0]).toBe(pathFor(idA, "thumb", photoVersion(changedAt)));
    expect(after[1]).toBe(before[1]);
  });

  it("still shows a tile, from the unversioned address, when the version is not known", () => {
    render(gallery([card(idA, null)], imagesFor));
    expect(screen.getByRole("img")).toHaveAttribute("src", pathFor(idA, "thumb"));
  });

  it("puts no words under or over a tile, so the family view shows no school number on the grid", () => {
    render(gallery([photoCard(idA, { tagged_usernames: ["Vikram"], uploader_school_number: "4321" })], imagesFor));
    expect(list()).toHaveTextContent(/^$/);
    expect(list().innerHTML).not.toMatch(/4321|Vikram|Asha/);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(gallery(photos, imagesFor));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PhotographGallery tile opening", () => {
  it("still tells the page which photograph was opened", async () => {
    const onOpen = vi.fn();
    render(view({ tiles: galleryProps(photos, sharedImages).tiles, imagesFor: sharedImages, onOpen }));
    await userEvent.click(screen.getAllByRole("button")[1]!);
    expect(onOpen).toHaveBeenCalledWith(idB);
  });
});

describe("PhotographGallery square grid", () => {
  it("sets three equal squares across a phone, with the thin gap, filling the width exactly", () => {
    render(gallery(sized));
    const grid = squareGrid(sized.length, 390);
    expect(grid.columns).toBe(3);
    expect(list()).toHaveStyle({ gridTemplateColumns: `repeat(3, ${grid.side}px)`, gridAutoRows: `${grid.side}px`, gap: `${GRID_GAP}px` });
  });

  it("puts each tile in the row and column the grid gave it, so the last row starts on the left", () => {
    render(gallery(sized.slice(0, 7)));
    const places = items().map((item) => [item.style.gridRowStart, item.style.gridColumnStart]);
    expect(places).toEqual([
      ["1", "1"], ["1", "2"], ["1", "3"],
      ["2", "1"], ["2", "2"], ["2", "3"],
      ["3", "1"],
    ]);
  });

  it("sets more squares across a wider screen", () => {
    screenWidth(1120);
    render(gallery(sized));
    expect(list().style.gridTemplateColumns).toBe(`repeat(${squareGrid(sized.length, 1120).columns}, ${squareGrid(sized.length, 1120).side}px)`);
    expect(squareGrid(sized.length, 1120).columns).toBeGreaterThan(3);
  });

  it("gives a photograph whose size is not known the same square as one whose size is", () => {
    const { unmount } = render(gallery(sized.map((photo) => card(photo.id, updatedAt))));
    const guessed = [list().getAttribute("style"), items().map((item) => item.getAttribute("style"))];
    unmount();
    render(gallery(sized));
    expect([list().getAttribute("style"), items().map((item) => item.getAttribute("style"))]).toEqual(guessed);
  });

  it("keeps every square exactly where it was when the pictures arrive", () => {
    render(gallery(sized));
    const before = [list().getAttribute("style"), items().map((item) => item.getAttribute("style"))];
    for (const image of screen.getAllByRole("img")) fireEvent.load(image);
    expect([list().getAttribute("style"), items().map((item) => item.getAttribute("style"))]).toEqual(before);
  });

  it("keeps the squares already drawn where they were when more photographs are added below", () => {
    const { rerender } = render(gallery(sized.slice(0, 4)));
    const before = items().map((item) => item.getAttribute("style"));
    rerender(gallery(sized));
    expect(items().slice(0, 4).map((item) => item.getAttribute("style"))).toEqual(before);
  });

  it("draws exactly the photographs it is given, no more and no fewer, in one list with no year headings", () => {
    render(gallery(sized.slice(0, 3)));
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("runs edge to edge on a phone, past the page's side margins", () => {
    const { container } = render(gallery(sized));
    expect(container.firstElementChild?.querySelector("[data-grid-bleed]")).toHaveClass("bleed-x");
  });
});

describe("PhotographGallery loading", () => {
  it("shows soft placeholder boxes, announced as loading, while the first photographs load", () => {
    render(view({ loading: true }));
    expect(screen.getByRole("status")).toHaveTextContent(copy.archive.loading);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("puts the placeholder below the photographs when more are loading, so nothing above it moves", () => {
    const { container } = render(view({ tiles: galleryProps(sized.slice(0, 2)).tiles, loading: true }));
    const root = container.firstElementChild as HTMLElement;
    expect(root.firstElementChild).toContainElement(list());
    expect(root.lastElementChild).toContainElement(screen.getByRole("status"));
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });

  it("shows the empty sentence only when nothing is loading and there is nothing to show", () => {
    const { rerender } = render(view({ loading: true }));
    expect(screen.queryByText(copy.archive.empty)).not.toBeInTheDocument();
    rerender(view({ loading: false }));
    expect(screen.getByText(copy.archive.empty)).toBeInTheDocument();
  });

  it("shows an error in words, in the page, not as a broken layout", () => {
    render(view({ error: copy.archive.loadFailed }));
    expect(screen.getByText(copy.archive.loadFailed)).toBeInTheDocument();
  });

  it("offers more photographs when there are more", async () => {
    const onLoadMore = vi.fn();
    render(view({ tiles: galleryProps(sized).tiles, canLoadMore: true, onLoadMore }));
    await userEvent.click(screen.getByRole("button", { name: copy.archive.loadMore }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations while loading, when empty, or with photographs", async () => {
    const loading = render(view({ loading: true }));
    expect(await axe(loading.container)).toHaveNoViolations();
    loading.unmount();
    const empty = render(view({}));
    expect(await axe(empty.container)).toHaveNoViolations();
    empty.unmount();
    const filled = render(gallery(sized));
    expect(await axe(filled.container)).toHaveNoViolations();
  });
});
