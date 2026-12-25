import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { sharedImagePath, photoImagePath, photoVersion } from "@ajinkyans/core";
import type { FeedCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { galleryProps, galleryView as gallery } from "@/screen-test/gallery-view";
import { laidOut } from "@/screen-test/photo-layout";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { archiveTiles } from "@/view-models/archive-tiles";
import { sharedImages, memberImages } from "@/view-models/photo-images";
import { PhotographGallery } from "./photograph-gallery";

const idA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const idB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";

function card(id: string, version: string | null, size: { width: number | null; height: number | null } = { width: null, height: null }): FeedCard {
  return photoCard(id, { updated_at: version, ...size });
}

const view = (props: Partial<React.ComponentProps<typeof PhotographGallery>>) => <PhotographGallery {...galleryProps([], memberImages, props)} />;
const photos = [card(idA, updatedAt), card(idB, changedAt)];
const sized = Array.from({ length: 8 }, (_, n) => card(cardId(n + 10), updatedAt, { width: 4000, height: 3000 }));
const list = () => screen.getByRole("list");
const items = () => screen.getAllByRole("listitem");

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

  it("puts no words under or over a tile, so the family view shows no name on the grid", () => {
    render(gallery([photoCard(idA, { tagged_usernames: ["Vikram"] })], imagesFor));
    expect(list()).toHaveTextContent(/^$/);
    expect(list().innerHTML).not.toMatch(/Vikram|Asha/);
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
  it("is set by the stylesheet alone, so it is the same in the server's HTML, before any script has measured anything", () => {
    render(gallery(sized));
    expect(list()).toHaveClass("photo-grid");
    expect(list().parentElement).toHaveClass("photo-grid-room");
    expect(renderToString(gallery(sized)).match(/data-photo-id/g)).toHaveLength(sized.length);
  });

  it("puts the squares in the order of the list, and gives none a place or a size of its own", () => {
    const { container } = render(gallery(sized));
    expect(items().map((item) => item.querySelector("[data-photo-id]")?.getAttribute("data-photo-id"))).toEqual(sized.map((photo) => photo.id));
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("gives a photograph whose size is not known the same square as one whose size is", () => {
    render(gallery([sized[0]!, card(idA, updatedAt)]));
    const [known, guessed] = items();
    expect(guessed!.className).toBe(known!.className);
  });

  it("keeps every square as it was when the pictures arrive and when more photographs are added below", () => {
    const { rerender } = render(gallery(sized.slice(0, 4)));
    const before = items();
    for (const image of screen.getAllByRole("img")) fireEvent.load(image);
    rerender(gallery(sized));
    expect(items().slice(0, 4)).toEqual(before);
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

  it("offers more under a few photographs just as it does under many", async () => {
    const onLoadMore = vi.fn();
    render(view({ tiles: galleryProps(sized.slice(0, 1)).tiles, canLoadMore: true, onLoadMore }));
    await userEvent.click(screen.getByRole("button", { name: copy.archive.loadMore }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("says that more could not load, below the photographs, beside the button that tries again", () => {
    render(view({ tiles: galleryProps(sized).tiles, canLoadMore: true, moreFailed: true }));
    expect(screen.getByRole("alert")).toHaveTextContent(copy.archive.loadMoreFailed);
    expect(screen.getByRole("button", { name: copy.archive.loadMore })).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(sized.length);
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

describe("PhotographGallery one photograph at a time", () => {
  const single = (props: Partial<React.ComponentProps<typeof PhotographGallery>> = {}) => laidOut("single", view({ tiles: galleryProps(sized).tiles, ...props }));

  it("shows each photograph whole, in the list's order, from its screen-size copy", () => {
    render(single());
    expect(screen.getAllByRole("img").map((image) => image.getAttribute("src"))).toEqual(sized.map((photo) => memberImages(photo).display));
    expect(document.querySelector(".photo-grid")).toBeNull();
    expect(items().map((item) => item.querySelector("[data-photo-id]")?.getAttribute("data-photo-id"))).toEqual(sized.map((photo) => photo.id));
  });

  it("is the same in the server's HTML, so the squares are never seen first", () => {
    const html = renderToString(single());
    expect(html).not.toContain("photo-grid");
    expect(html.match(/data-photo-id/g)).toHaveLength(sized.length);
  });

  it("opens the photograph that was tapped, and draws the actions the screen gives each one", async () => {
    const onOpen = vi.fn();
    render(single({ onOpen, cardActionsFor: (photo) => <span>{`actions for ${photo.id}`}</span> }));
    await userEvent.click(screen.getAllByRole("button")[1]!);
    expect(onOpen).toHaveBeenCalledWith(sized[1]!.id);
    for (const { id } of sized) expect(screen.getByText(`actions for ${id}`)).toBeInTheDocument();
  });

  it("keeps the photographs above still while more load, and passes the accessibility check", async () => {
    const { container } = render(single({ loading: true }));
    expect(container.querySelector("ul")!.compareDocumentPosition(screen.getByRole("status")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PhotographGallery what the browser asks for first", () => {
  const posts = Array.from({ length: 9 }, (_, index) => postOf([index * 2 + 1, index * 2 + 2].map((n) => photoCard(cardId(n)))));
  const props = galleryProps([], memberImages, { tiles: archiveTiles(posts, memberImages) });
  const asked = () => screen.getAllByRole("img").map((image) => [image.getAttribute("fetchpriority"), image.getAttribute("loading")].join(" "));
  const [now, later] = ["high eager", " lazy"];

  it("is the top of the grid, before the app's scripts, and the rest only as the member comes near", () => {
    render(<PhotographGallery {...props} />);
    expect(asked()).toEqual([...Array<string>(6).fill(now), ...Array<string>(3).fill(later)]);
  });

  it("is one photograph where they are shown whole, not the others of its post, which are out of sight beside it", () => {
    render(laidOut("single", <PhotographGallery {...props} />));
    expect(asked()).toEqual([now, ...Array<string>(17).fill(later)]);
  });
});
