import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoCard } from "@ajinkyans/core";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { glanceImages, memberImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";
import { SHEET_HISTORY_KEY, sheetOnTop } from "./use-sheet";
import { openedPhotoId } from "./lightbox";

const photos = [photoCard(cardId(1)), photoCard(cardId(2)), photoCard(cardId(3))];
const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

beforeEach(() => {
  window.history.replaceState(null, "");
  vi.stubGlobal("Image", class { decoding = ""; src = ""; });
});
afterEach(() => vi.unstubAllGlobals());

function grid(list: readonly PhotoCard[] = photos, imagesFor = memberImages) {
  return renderHook(({ items }) => usePhotoGrid(items, imagesFor), { initialProps: { items: list } });
}

describe("usePhotoGrid", () => {
  it("gives one tile per photograph, in the list's order, from the thumbnail address", () => {
    const { result } = grid(photos, glanceImages);
    expect(ids(result.current.tiles)).toEqual(ids(photos));
    expect(result.current.tiles.map((tile) => tile.url)).toEqual(photos.map((photo) => glanceImages(photo).thumb));
  });

  it("opens a photograph by its id and moves through the list", () => {
    const { result } = grid();
    act(() => result.current.openPhotograph(cardId(2)));
    expect(result.current.openPhoto?.id).toBe(cardId(2));
    expect([result.current.hasPrevious, result.current.hasNext]).toEqual([true, true]);
    act(() => result.current.nextPhotograph());
    expect(result.current.openPhoto?.id).toBe(cardId(3));
    expect(result.current.hasNext).toBe(false);
  });

  it("takes a removed photograph out of the grid and out of the viewer straight away", () => {
    const { result } = grid();
    act(() => result.current.removePhotograph(cardId(2)));
    expect(ids(result.current.tiles)).toEqual([cardId(1), cardId(3)]);
    act(() => result.current.openPhotograph(cardId(1)));
    act(() => result.current.nextPhotograph());
    expect(result.current.openPhoto?.id).toBe(cardId(3));
  });

  it("keeps a removed photograph out even when an older copy of the list still has it", () => {
    const { result, rerender } = grid();
    act(() => result.current.removePhotograph(cardId(1)));
    rerender({ items: [...photos, photoCard(cardId(4))] });
    expect(ids(result.current.tiles)).toEqual([cardId(2), cardId(3), cardId(4)]);
  });

  it("leaves the list alone for an id it does not have", () => {
    const { result } = grid();
    act(() => result.current.removePhotograph("not-a-photo"));
    expect(ids(result.current.tiles)).toEqual(ids(photos));
  });

  it("closes the details sheet and the viewer together when the open photograph is removed from its details", async () => {
    window.history.pushState({ start: true }, "");
    const { result } = grid();
    act(() => result.current.openPhotograph(cardId(2)));
    act(() => window.history.pushState({ [SHEET_HISTORY_KEY]: true }, ""));
    act(() => result.current.removePhotograph(cardId(2)));
    await waitFor(() => expect(result.current.openPhoto).toBeNull());
    expect(ids(result.current.tiles)).toEqual([cardId(1), cardId(3)]);
    await waitFor(() => expect(window.history.state).toEqual({ start: true }));
    expect(sheetOnTop()).toBe(false);
    expect(openedPhotoId(window.history.state)).toBeNull();
  });
});
