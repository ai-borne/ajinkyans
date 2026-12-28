import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedImagePath, photoImagePath, photoVersion } from "@ajinkyans/core";
import type { FeedCard } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { PhotographGallery } from "./photograph-gallery";
import { galleryProps, galleryView as gallery } from "@/screen-test/gallery-view";
import { CARD_UPDATED_AT, cardId, photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { fingers, openDetails } from "@/screen-test/viewer-page";
import { archiveTiles } from "@/view-models/archive-tiles";
import { sharedImages, memberImages } from "@/view-models/photo-images";

const photos = [photoCard(cardId(1)), photoCard(cardId(2))];
const sources = [
  ["a member's archive", memberImages, photoImagePath],
  ["the family link", sharedImages, sharedImagePath],
] as const;

beforeEach(() => {
  window.history.replaceState(null, "");
});
afterEach(() => vi.restoreAllMocks());

const details = () => openDetails(userEvent.setup());

describe.each(sources)("PhotographGallery viewer on %s", (_name, imagesFor, pathFor) => {
  it("opens a photograph from its versioned display address", () => {
    render(gallery(photos, imagesFor, photos[0]!));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", pathFor(cardId(1), "display", photoVersion(CARD_UPDATED_AT)));
  });

  it("names the open photograph by the date in words", () => {
    render(gallery(photos, imagesFor, photos[0]!));
    expect(screen.getByRole("dialog", { name: copy.archive.alt("21 Jun 1998") })).toBeInTheDocument();
  });

  it("shows who added it in the details, and leaves who is tagged to the tag box under them", async () => {
    const tagged = photoCard(cardId(1), { tagged_usernames: ["Vikram"], uploader_username: "Meera" });
    render(gallery([tagged], imagesFor, tagged));
    const sheet = await details();
    expect(sheet).toHaveTextContent("Meera");
    expect(sheet).not.toHaveTextContent("Vikram");
  });
});

describe("PhotographGallery viewer from one post to the next", () => {
  it("leaves more room before another post's photograph than before the same post's next one", () => {
    const [first, second, third] = [1, 2, 3].map((n) => photoCard(cardId(n))) as [FeedCard, FeedCard, FeedCard];
    const tiles = archiveTiles([postOf([first, second]), postOf([third])], memberImages);
    render(<PhotographGallery {...galleryProps([], memberImages, { tiles, previousPhoto: first, openPhoto: second, nextPhoto: third })} />);
    const [before, , after] = [...document.querySelectorAll<HTMLElement>("[data-viewer-photo]")].map((photograph) => photograph.style.transform);
    expect(before).toContain("--spacing-viewer-gap");
    expect(after).toContain("--spacing-viewer-post-gap");
  });
});

describe("PhotographGallery viewer for a held photograph", () => {
  it("marks only the held photograph's tile, and says so first in the viewer's details", async () => {
    const held = photoCard(cardId(1), { held: true });
    const { rerender } = render(gallery([held, photoCard(cardId(2))], memberImages));
    expect(screen.getAllByRole("button", { name: new RegExp(copy.archive.waitingForReview) })).toHaveLength(1);
    rerender(gallery([held, photoCard(cardId(2))], memberImages, held));
    const sheet = await details();
    expect(within(sheet).getAllByRole("definition")[0]).toHaveTextContent(copy.archive.waitingForReview);
  });
});

describe("PhotographGallery viewer actions", () => {
  it("puts the actions a page gives for the open photograph in its details sheet", async () => {
    render(gallery(photos, memberImages, photos[1]!, (photo) => <button type="button">{`Act on ${photo.id}`}</button>));
    const sheet = await details();
    expect(within(sheet).getByRole("button", { name: `Act on ${cardId(2)}` })).toBeInTheDocument();
  });

  it("shows no actions where the page gives none, as on the family link", async () => {
    render(gallery(photos, sharedImages, photos[0]!));
    const sheet = await details();
    expect(within(sheet).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("link")).not.toBeInTheDocument();
    expect(sheet.querySelector("[data-sheet-body]")?.lastElementChild?.tagName).toBe("DL");
  });
});

describe("PhotographGallery viewer action row", () => {
  const tapTwice = () => {
    fingers.tap();
    fingers.tap();
  };

  it("puts the row a page gives for the open photograph under it, and hands a double tap over with that photograph", () => {
    const onLike = vi.fn();
    const actionRowFor = (photo: { id: string }) => <button type="button">{`Row for ${photo.id}`}</button>;
    render(<PhotographGallery {...galleryProps(photos, memberImages, { openPhoto: photos[1]!, actionRowFor, onLike })} />);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: `Row for ${cardId(2)}` })).toBeInTheDocument();
    tapTwice();
    expect(onLike).toHaveBeenCalledWith(photos[1]);
  });

  it("has no row and no like where the page gives none, as on the family link", () => {
    render(gallery(photos, sharedImages, photos[0]!));
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: new RegExp(`^${copy.likes.like}`) })).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: copy.share.open })).not.toBeInTheDocument();
    tapTwice();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
