import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedPost } from "@ajinkyans/core/client";
import { withProviders } from "@/screen-test/fake-supabase";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postOf, postsOf } from "@/screen-test/photo-post";
import { sharedImages, memberImages } from "./photo-images";
import { usePhotoGrid } from "./use-photo-grid";
import { SHEET_HISTORY_KEY, sheetOnTop } from "./use-sheet";
import { openedPhotoId } from "./lightbox";

const photos = [photoCard(cardId(1)), photoCard(cardId(2)), photoCard(cardId(3))];
const posts = postsOf(photos);
// The whole of each post, for the one request that asks for it by itself.
let whole: Record<string, FeedPost | "fails">;
const read = vi.fn(async (id: string) => {
  const post = whole[id];
  if (!post || post === "fails") throw new Error("no answer");
  return [post];
});
const askFor = (id: string) => ({ queryKey: ["post", id], queryFn: () => read(id) });
const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

beforeEach(() => {
  whole = {};
  read.mockClear();
  window.history.replaceState(null, "");
});

function grid(list: readonly FeedPost[] = posts, imagesFor = memberImages) {
  const { Providers } = withProviders(null);
  return renderHook(({ items }) => usePhotoGrid(items, imagesFor, askFor), { initialProps: { items: list }, wrapper: Providers });
}

describe("usePhotoGrid", () => {
  it("gives one tile per post, in the list's order, from the thumbnail address", () => {
    const { result } = grid(posts, sharedImages);
    expect(ids(result.current.tiles)).toEqual(ids(photos));
    expect(result.current.tiles.map((tile) => tile.url)).toEqual(photos.map((photo) => sharedImages(photo).thumb));
  });

  it("opens a photograph by its id and moves through the list", () => {
    const { result } = grid();
    act(() => result.current.openPhotograph(cardId(2)));
    expect(result.current.openPhoto?.id).toBe(cardId(2));
    expect([result.current.previousPhoto?.id, result.current.nextPhoto?.id]).toEqual([cardId(1), cardId(3)]);
    act(() => result.current.nextPhotograph());
    expect(result.current.openPhoto?.id).toBe(cardId(3));
    expect(result.current.nextPhoto).toBeNull();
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
    rerender({ items: [...posts, postOf([photoCard(cardId(4))])] });
    expect(ids(result.current.tiles)).toEqual([cardId(2), cardId(3), cardId(4)]);
  });

  it("leaves the list alone for an id it does not have", () => {
    const { result } = grid();
    act(() => result.current.removePhotograph("not-a-photo"));
    expect(ids(result.current.tiles)).toEqual(ids(photos));
  });

  it("reads a tagged photograph's post again by itself, so its names are right though its page of the list is never read again", async () => {
    const { result } = grid();
    const tagged = () => [result.current.postOf(cardId(2))!.tagged_usernames, result.current.photos[1]!.tagged_usernames];
    act(() => result.current.openPhotograph(cardId(2)));
    const before = result.current.photos[1]!;
    const post = result.current.postOf(cardId(2))!;
    whole[post.id] = { ...post, tagged_usernames: ["1204"], photos: [{ ...post.photos[0]!, tagged_usernames: ["1204"], like_count: 99 }] };
    act(() => result.current.readTagsAgain(cardId(2)));
    await waitFor(() => expect(tagged()).toEqual([["1204"], ["1204"]]));
    expect(read.mock.calls).toEqual([[post.id]]);
    // Only the tags are taken from it. The photograph on the screen stays as it is, and stays open.
    expect(result.current.photos[1]).toEqual({ ...before, tagged_usernames: ["1204"] });
    expect(result.current.openPhoto?.id).toBe(cardId(2));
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

describe("usePhotoGrid over posts of several photographs", () => {
  const numbered = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, n) => photoCard(cardId(from + n)));
  const all = postOf(numbered(10, 14), { id: "big" });
  // As a list brings it: its first two photographs, and how many there are.
  const begun = { ...all, photos: all.photos.slice(0, 2) };
  const list = [posts[0]!, begun, posts[1]!];

  it("is one tile, however many photographs it has, and asks for no more than the list brought until the member goes in", async () => {
    const { result } = grid(list);
    expect(result.current.tiles.map(({ id, count }) => [id, count])).toEqual([[cardId(1), 1], ["big", 5], [cardId(2), 1]]);
    await act(async () => undefined);
    expect(read).not.toHaveBeenCalled();
  });

  it("goes through every photograph of a post in the viewer before the next post, and never passes one by while it is on its way", async () => {
    whole = { big: all };
    const { result } = grid(list);
    act(() => result.current.openPhotograph(cardId(11)));
    expect(result.current.nextPhoto).toBeNull();
    await waitFor(() => expect(result.current.nextPhoto).not.toBeNull());
    const seen = [result.current.openPhoto?.id];
    while (result.current.nextPhoto) {
      act(() => result.current.nextPhotograph());
      seen.push(result.current.openPhoto?.id);
    }
    expect(seen).toEqual([11, 12, 13, 14, 2].map(cardId));
    expect(read.mock.calls).toEqual([["big"]]);
  });

  it("has the neighbours of the open post ready before they are reached", async () => {
    whole = { big: all };
    const { result } = grid(list);
    act(() => result.current.openPhotograph(cardId(1)));
    await waitFor(() => expect(result.current.photos).toHaveLength(7));
  });

  it("goes on past a post whose others cannot be read, so the member is never stuck", async () => {
    whole = { big: "fails" };
    const { result } = grid(list);
    act(() => result.current.openPhotograph(cardId(11)));
    await waitFor(() => expect(result.current.nextPhoto).not.toBeNull());
    act(() => result.current.nextPhotograph());
    expect(result.current.openPhoto?.id).toBe(cardId(2));
  });

  it("reads the rest of a post once when the member swipes into it, and keeps the addresses already shown", async () => {
    const link = { by: "x", until: 1, signature: "first" };
    const signed = { ...begun, photos: begun.photos.map((photo) => ({ ...photo, link })) };
    whole = { big: { ...all, photos: all.photos.map((photo) => ({ ...photo, link: { ...link, signature: "second" } })) } };
    const { result } = grid([signed]);
    act(() => result.current.reachPost("big"));
    act(() => result.current.reachPost("big"));
    await waitFor(() => expect(result.current.tiles[0]!.post.photos).toHaveLength(5));
    expect(result.current.tiles[0]!.post.photos.map((photo) => photo.link?.signature)).toEqual(["first", "first", "second", "second", "second"]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("counts one less when one of its photographs is removed, and goes when its last one or the post itself is", () => {
    const two = postOf(numbered(10, 11), { id: "two" });
    const { result } = grid([posts[0]!, two]);
    act(() => result.current.removePhotograph(cardId(10)));
    expect(result.current.tiles[1]).toMatchObject({ id: "two", count: 1, photo: { id: cardId(11) } });
    act(() => result.current.removePhotograph(cardId(11)));
    expect(ids(result.current.tiles)).toEqual([cardId(1)]);
    const other = grid([posts[0]!, two]);
    act(() => other.result.current.removePost("two"));
    expect(ids(other.result.current.tiles)).toEqual([cardId(1)]);
    expect(ids(other.result.current.photos)).toEqual([cardId(1)]);
  });

  it("closes the sheet and the viewer together when the open photograph's whole post is removed", async () => {
    window.history.pushState({ start: true }, "");
    const { result } = grid([posts[0]!, all]);
    act(() => result.current.openPhotograph(cardId(12)));
    act(() => window.history.pushState({ [SHEET_HISTORY_KEY]: true }, ""));
    act(() => result.current.removePost("big"));
    await waitFor(() => expect(window.history.state).toEqual({ start: true }));
    expect(result.current.openPhoto).toBeNull();
  });

  it("says which of its post's photographs is open, out of all there are, and nothing for a post of one", () => {
    const { result } = grid(list);
    expect(result.current.place).toBeNull();
    act(() => result.current.openPhotograph(cardId(11)));
    expect(result.current.place).toEqual({ position: 2, count: 5 });
    act(() => result.current.previousPhotograph());
    expect(result.current.place).toEqual({ position: 1, count: 5 });
    act(() => result.current.previousPhotograph());
    expect(result.current.openPhoto?.id).toBe(cardId(1));
    expect(result.current.place).toBeNull();
  });

  it("knows which post a photograph is in", () => {
    const { result } = grid([posts[0]!, all]);
    expect(result.current.postOf(cardId(13))?.id).toBe("big");
    expect(result.current.postOf("nowhere")).toBeNull();
  });
});
