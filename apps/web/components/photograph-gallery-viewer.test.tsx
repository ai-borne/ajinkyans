import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedImagePath, photoImagePath, photoVersion } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { PhotographGallery } from "./photograph-gallery";
import { galleryProps, galleryView as gallery, screenWidth } from "@/screen-test/gallery-view";
import { CARD_UPDATED_AT, cardId, photoCard } from "@/screen-test/photo-card";
import { sharedImages, memberImages } from "@/view-models/photo-images";

const photos = [photoCard(cardId(1)), photoCard(cardId(2))];
const sources = [
  ["a member's archive", memberImages, photoImagePath],
  ["the family link", sharedImages, sharedImagePath],
] as const;

beforeEach(() => {
  window.history.replaceState(null, "");
  screenWidth(390);
});
afterEach(() => vi.restoreAllMocks());

async function details() {
  await userEvent.setup().click(screen.getByRole("button", { name: copy.photo.details }));
  return screen.getByRole("dialog", { name: copy.photo.details });
}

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

  it("shows names only in the details, never a school number", async () => {
    const tagged = photoCard(cardId(1), { tagged_usernames: ["Vikram"], uploader_username: "Meera", uploader_school_number: "4321" });
    render(gallery([tagged], imagesFor, tagged));
    const sheet = await details();
    expect(sheet).toHaveTextContent("Vikram");
    expect(sheet).toHaveTextContent("Meera");
    expect(sheet).not.toHaveTextContent("4321");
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
    expect(sheet.querySelector("[data-sheet-panel]")?.lastElementChild?.tagName).toBe("DL");
  });
});

describe("PhotographGallery viewer action row", () => {
  const tapTwice = () => {
    const stage = screen.getByRole("dialog").querySelector("img")!.parentElement!;
    for (let n = 0; n < 2; n += 1) {
      fireEvent.touchStart(stage, { touches: [{ clientX: 120, clientY: 120 }] });
      fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 120, clientY: 120 }], touches: [] });
    }
  };

  it("puts the row a page gives for the open photograph under it, and hands a double tap over with that photograph", () => {
    const onLike = vi.fn();
    const actionRowFor = (photo: (typeof photos)[number]) => <button type="button">{`Row for ${photo.id}`}</button>;
    render(<PhotographGallery {...galleryProps(photos, memberImages, { openPhoto: photos[1]!, actionRowFor, onLike })} />);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: `Row for ${cardId(2)}` })).toBeInTheDocument();
    tapTwice();
    expect(onLike).toHaveBeenCalledWith(photos[1]);
  });

  it("has no row and no like where the page gives none, as on the family link", () => {
    render(gallery(photos, sharedImages, photos[0]!));
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: copy.likes.like })).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: copy.share.open })).not.toBeInTheDocument();
    tapTwice();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
