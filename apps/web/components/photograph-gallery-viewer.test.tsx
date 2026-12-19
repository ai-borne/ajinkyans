import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { glanceImagePath, photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { galleryView as gallery } from "@/screen-test/gallery-view";
import { CARD_UPDATED_AT, cardId, photoCard } from "@/screen-test/photo-card";
import { glanceImages, memberImages } from "@/view-models/photo-images";

const photos = [photoCard(cardId(1)), photoCard(cardId(2))];
const sources = [
  ["a member's archive", memberImages, photoImagePath],
  ["the family link", glanceImages, glanceImagePath],
] as const;

describe.each(sources)("PhotographGallery viewer on %s", (_name, imagesFor, pathFor) => {
  it("opens a photograph from its versioned display address", () => {
    render(gallery(photos, imagesFor, photos[0]!));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", pathFor(cardId(1), "display", photoVersion(CARD_UPDATED_AT)));
  });
});

describe("PhotographGallery viewer for a held photograph", () => {
  it("marks only the held photograph's tile, and says so in the viewer's caption", () => {
    const held = photoCard(cardId(1), { held: true });
    const { rerender } = render(gallery([held, photoCard(cardId(2))], memberImages));
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(1);
    rerender(gallery([held, photoCard(cardId(2))], memberImages, held));
    expect(screen.getAllByText(copy.archive.waitingForReview)).toHaveLength(2);
  });
});
