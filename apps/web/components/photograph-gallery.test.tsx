import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { glanceImagePath, photoImagePath, photoVersion, type PhotoCard } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { glanceImages, memberImages } from "@/view-models/photo-images";
import { photoAlt, photoCaptionLines } from "@/view-models/photograph-caption";
import { PhotographGallery } from "./photograph-gallery";

const idA = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const idB = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const updatedAt = "2026-12-18T10:00:00.123456+00:00";
const changedAt = "2026-12-19T09:15:00.000001+00:00";

function card(id: string, version: string | null): PhotoCard {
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
  };
}

function gallery(photos: PhotoCard[], imagesFor: typeof memberImages, open: PhotoCard | null = null) {
  return (
    <PhotographGallery
      groups={[{ year: 1998, photos }]}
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

describe("PhotographGallery tile opening", () => {
  it("still tells the page which photograph was opened", async () => {
    const onOpen = vi.fn();
    render(
      <PhotographGallery
        groups={[{ year: 1998, photos }]}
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
