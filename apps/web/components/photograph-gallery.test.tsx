import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { glanceImagePath, photoImagePath, photoVersion, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { TILE_GAP } from "@/lib/gallery-layout";
import { archiveTileGroups, laidOutTiles } from "@/view-models/archive-tiles";
import { glanceImages, memberImages } from "@/view-models/photo-images";
import { photoAlt, photoCaptionLines } from "@/view-models/photograph-caption";
import { PhotographGallery } from "./photograph-gallery";

const idA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const idB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";

function card(id: string, version: string | null, size: { width: number | null; height: number | null } = { width: null, height: null }): PhotoCard {
  return {
    id,
    uploader_id: "u1",
    uploader_username: "Asha",
    uploader_school_number: "1001",
    capture_year: 1998,
    capture_on: "1998-06-21",
    decade: 1990,
    batch_year: 2001,
    house: "karve",
    occasion: "sports",
    occasion_note: null,
    created_at: "2021-01-01T00:00:00Z",
    tagged_usernames: [],
    updated_at: version,
    ...size,
  };
}

function gallery(photos: PhotoCard[], imagesFor: typeof memberImages, open: PhotoCard | null = null) {
  return (
    <PhotographGallery
      groups={archiveTileGroups([{ year: 1998, photos }], imagesFor)}
      imagesFor={imagesFor}
      loading={false}
      error={null}
      empty={copy.archive.empty}
      canLoadMore={false}
      openPhoto={open}
      detailHref={null}
      hasPrevious={false}
      hasNext={false}
      linesFor={(photo) => photoCaptionLines(photo, { includeBatch: true })}
      altFor={photoAlt}
      onLoadMore={vi.fn()}
      onOpen={vi.fn()}
      onClose={vi.fn()}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
    />
  );
}

const photos = [card(idA, updatedAt), card(idB, changedAt)];
const sources = [
  ["a member's archive", memberImages, photoImagePath],
  ["the family link", glanceImages, glanceImagePath],
] as const;

describe.each(sources)("PhotographGallery on %s", (_name, imagesFor, pathFor) => {
  it("loads every tile from its own versioned thumbnail address, and never from the original", () => {
    render(gallery(photos, imagesFor));
    const images = screen.getAllByRole("img");
    expect(images.map((image) => image.getAttribute("src"))).toEqual([
      pathFor(idA, "thumb", photoVersion(updatedAt)),
      pathFor(idB, "thumb", photoVersion(changedAt)),
    ]);
    for (const image of images) expect(image.getAttribute("src")).not.toMatch(/master/);
  });

  it("opens a photograph from its versioned display address", async () => {
    render(gallery(photos, imagesFor, photos[0]!));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", pathFor(idA, "display", photoVersion(updatedAt)));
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

  it("has no accessibility violations", async () => {
    const { container } = render(gallery(photos, imagesFor));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PhotographGallery held photographs", () => {
  it("marks only the held photograph's tile, and says so in the viewer's caption", () => {
    const held = { ...card(idA, updatedAt), held: true };
    const { rerender } = render(gallery([held, card(idB, updatedAt)], memberImages));
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(1);
    rerender(gallery([held, card(idB, updatedAt)], memberImages, held));
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(2);
  });
});

describe("PhotographGallery tile opening", () => {
  it("still tells the page which photograph was opened", async () => {
    const onOpen = vi.fn();
    render(
      <PhotographGallery
        groups={archiveTileGroups([{ year: 1998, photos }], glanceImages)}
        imagesFor={glanceImages}
        loading={false}
        error={null}
        empty={copy.glance.empty}
        canLoadMore={false}
        openPhoto={null}
        detailHref={null}
        hasPrevious={false}
        hasNext={false}
        linesFor={() => []}
        altFor={photoAlt}
        onLoadMore={vi.fn()}
        onOpen={onOpen}
        onClose={vi.fn()}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    await userEvent.click(screen.getAllByRole("button")[1]!);
    expect(onOpen).toHaveBeenCalledWith(idB);
  });
});

// jsdom has no layout. This gives every element the width the page around the gallery would have.
function screenWidth(width: number) {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(width);
}

function view(props: Partial<React.ComponentProps<typeof PhotographGallery>>) {
  return (
    <PhotographGallery
      groups={[]}
      imagesFor={memberImages}
      loading={false}
      error={null}
      empty={copy.archive.empty}
      canLoadMore={false}
      openPhoto={null}
      detailHref={null}
      hasPrevious={false}
      hasNext={false}
      linesFor={() => []}
      altFor={photoAlt}
      onLoadMore={vi.fn()}
      onOpen={vi.fn()}
      onClose={vi.fn()}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      {...props}
    />
  );
}

const ids = Array.from({ length: 8 }, (_, n) => `7d3f5a52-0c2e-4f6e-9a55-${String(n + 10).padStart(12, "0")}`);
const sized = ids.map((id) => card(id, updatedAt, { width: 4000, height: 3000 }));

afterEach(() => vi.restoreAllMocks());

describe("PhotographGallery rows", () => {
  it("lays the tiles out in rows of even height that fill the screen's width", () => {
    screenWidth(800);
    render(gallery(sized, memberImages));
    const tiles = screen.getAllByRole("listitem");
    const wanted = laidOutTiles(archiveTileGroups([{ year: 1998, photos: sized }], memberImages)[0]!.tiles, 800);
    expect(tiles.map((tile) => tile.style.width)).toEqual(wanted.map((item) => `${item.box.width}px`));
    const firstRow = wanted.filter((item) => item.row === 0);
    expect(firstRow.length).toBeGreaterThan(1);
    expect(firstRow.reduce((sum, item) => sum + item.box.width, 0) + TILE_GAP * (firstRow.length - 1)).toBe(800);
  });

  it("spaces the tiles by the same gap the layout counted", () => {
    screenWidth(800);
    render(gallery(sized, memberImages));
    expect(screen.getByRole("list")).toHaveStyle({ gap: `${TILE_GAP}px` });
  });

  it("lays the tiles out again when the screen is a different width", () => {
    screenWidth(360);
    const narrow = render(gallery(sized, memberImages));
    const before = screen.getAllByRole("listitem").map((tile) => tile.style.width);
    narrow.unmount();
    screenWidth(1280);
    render(gallery(sized, memberImages));
    expect(screen.getAllByRole("listitem").map((tile) => tile.style.width)).not.toEqual(before);
  });

  it("gives every tile its own height, as well as its width, before any picture has arrived", () => {
    screenWidth(800);
    render(gallery(sized, memberImages));
    for (const image of screen.getAllByRole("img")) expect(image.parentElement?.style.height).toMatch(/^\d+px$/);
  });

  it("keeps every tile's box exactly as it was when the pictures arrive", () => {
    screenWidth(800);
    render(gallery(sized, memberImages));
    const boxes = () => screen.getAllByRole("listitem").map((tile) => [tile.style.width, tile.querySelector("span")?.style.height]);
    const before = boxes();
    for (const image of screen.getAllByRole("img")) fireEvent.load(image);
    expect(boxes()).toEqual(before);
  });

  it("shows photographs whose size is not known yet in the same boxes they get once it is", () => {
    screenWidth(800);
    const unknown = sized.map((photo) => card(photo.id, updatedAt));
    const first = render(gallery(unknown, memberImages));
    const guessed = screen.getAllByRole("listitem").map((tile) => tile.style.width);
    first.unmount();
    render(gallery(sized, memberImages));
    expect(screen.getAllByRole("listitem").map((tile) => tile.style.width)).toEqual(guessed);
  });

  it("draws exactly the photographs it is given, no more and no fewer", () => {
    render(gallery(sized.slice(0, 3), memberImages));
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });
});

describe("PhotographGallery year groups", () => {
  it("puts each year's heading above its own photographs, in the order given", () => {
    const groups = archiveTileGroups(
      [
        { year: 2001, photos: [sized[0]!] },
        { year: 1998, photos: [sized[1]!, sized[2]!] },
        { year: null, photos: [sized[3]!] },
      ],
      memberImages,
    );
    render(view({ groups }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["2001", "1998", copy.undated]);
    expect(screen.getAllByRole("list").map((list) => within(list).getAllByRole("listitem").length)).toEqual([1, 2, 1]);
  });
});

describe("PhotographGallery loading", () => {
  it("shows soft placeholder boxes, announced as loading, while the first photographs load", () => {
    render(view({ loading: true }));
    expect(screen.getByRole("status")).toHaveTextContent(copy.archive.loading);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("puts the placeholder below the photographs when more are loading, so nothing above it moves", () => {
    const groups = archiveTileGroups([{ year: 1998, photos: sized.slice(0, 2) }], memberImages);
    const { container } = render(view({ groups, loading: true }));
    const root = container.firstElementChild as HTMLElement;
    expect(root.firstElementChild?.tagName).toBe("SECTION");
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

  it("has no accessibility violations while loading, when empty, or with photographs", async () => {
    const loading = render(view({ loading: true }));
    expect(await axe(loading.container)).toHaveNoViolations();
    loading.unmount();
    const empty = render(view({}));
    expect(await axe(empty.container)).toHaveNoViolations();
    empty.unmount();
    screenWidth(800);
    const filled = render(gallery(sized, memberImages));
    expect(await axe(filled.container)).toHaveNoViolations();
  });
});
