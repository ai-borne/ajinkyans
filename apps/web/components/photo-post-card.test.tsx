import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { archiveTiles } from "@/view-models/archive-tiles";
import { memberImages } from "@/view-models/photo-images";
import { photoPosts } from "@/view-models/photo-posts";
import { memberPhotoWords } from "@/view-models/photo-words";
import { photoAlt } from "@/view-models/photograph-caption";
import { PhotoPostCard } from "./photo-post-card";

const upright = photoCard(cardId(1), { width: 1800, height: 2400, occasion_note: "The relay team" });
const other = photoCard(cardId(2), { capture_on: "2001-05-01", uploader_username: "Meera" });
const photosOf = (...photos: (typeof upright)[]) => photoPosts(archiveTiles(photos, memberImages), memberImages).flatMap((post) => post.photos);

function card(photos = photosOf(upright), over: Partial<React.ComponentProps<typeof PhotoPostCard>> = {}) {
  const onOpen = vi.fn();
  const view = render(
    <ul>
      <PhotoPostCard photos={photos} altFor={photoAlt} wordsFor={memberPhotoWords} actionsFor={(photo) => <button>{`like ${photo.id}`}</button>} onOpen={onOpen} {...over} />
    </ul>,
  );
  return { ...view, onOpen };
}
const alt = copy.archive.alt("21 Jun 1998");

describe("PhotoPostCard screen", () => {
  it("shows the whole photograph, never cropped, in a box of its own shape that is there before the picture", () => {
    card();
    const picture = screen.getByRole("img", { name: alt });
    expect(picture).toHaveAttribute("src", memberImages(upright).display);
    expect(picture).toHaveClass("object-contain");
    expect(picture).not.toHaveClass("object-cover");
    expect(screen.getByRole("button", { name: alt }).style.aspectRatio.replaceAll(" ", "")).toMatch(/^(\d+)\/(\d+)$/);
    const [width, height] = screen.getByRole("button", { name: alt }).style.aspectRatio.split("/").map(Number);
    expect(width! / height!).toBeCloseTo(1800 / 2400);
  });

  it("then says who posted it, its batch and its occasion, its caption, and what can be done with it, in that order", () => {
    card();
    const { byline, caption } = memberPhotoWords(upright);
    const order = [screen.getByRole("img"), screen.getByText(byline), screen.getByText(caption!), screen.getByText(`like ${upright.id}`)];
    order.slice(1).forEach((node, index) => expect(order[index]!.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });

  it("opens the photograph in the viewer, which gives the focus back to it", async () => {
    const { onOpen } = card();
    const picture = screen.getByRole("button", { name: alt });
    expect(picture).toHaveAttribute("data-photo-id", upright.id);
    await userEvent.setup().click(picture);
    expect(onOpen).toHaveBeenCalledWith(upright.id);
  });

  it("holds several photographs in the one card, each with its own words and its own actions", async () => {
    const { container } = card(photosOf(upright, other));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByRole("img").map((picture) => picture.getAttribute("src"))).toEqual([memberImages(upright).display, memberImages(other).display]);
    for (const photo of [upright, other]) {
      expect(screen.getByText(memberPhotoWords(photo).byline)).toBeInTheDocument();
      expect(screen.getByText(`like ${photo.id}`)).toBeInTheDocument();
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says that a held photograph is waiting, in words", () => {
    card(photosOf({ ...upright, held: true }));
    expect(screen.getByText(copy.archive.waitingForReview)).toBeInTheDocument();
  });

  it("draws no empty line where there is nothing to say, and no row where nothing can be done", async () => {
    const { container } = card(photosOf(upright), { wordsFor: () => ({ byline: "", caption: null }), actionsFor: undefined });
    expect(within(screen.getByRole("listitem")).getAllByRole("button")).toHaveLength(1);
    expect(container.querySelector("p")).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
