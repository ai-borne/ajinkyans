import { describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE } from "./constants";
import { photosGone } from "./feed-gone";
import type { FeedPost } from "./feed-post";

const post = (n: number, photos: string[], count = photos.length, created_at = `2026-12-${String(28 - n).padStart(2, "0")}T00:00:00.123456+00:00`): FeedPost =>
  ({ id: `post-${String(n).padStart(2, "0")}`, created_at, photo_count: count, photos: photos.map((id) => ({ id })) }) as unknown as FeedPost;
/** A full page, newest first, each with one photograph. */
const page = (from: number) => Array.from({ length: PHOTO_PAGE_SIZE }, (_, n) => post(from + n, [`p${from + n}`]));

describe("which photographs a list shows to be gone when it is read again", () => {
  it("are those of a post that is no longer there, and one taken out of a post", () => {
    const before = [post(1, ["a", "b"]), post(2, ["c"]), post(3, ["d", "e"])];
    expect(photosGone(before, [post(1, ["b"]), post(3, ["d", "e"])])).toEqual(["a", "c"]);
    expect(photosGone(before, before)).toEqual([]);
    expect(photosGone(before, [])).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("are not those that newer posts have only pushed off the end of a full page", () => {
    const before = page(2);
    expect(photosGone(before, page(1))).toEqual([]);
    const without = page(1).filter(({ id }) => id !== "post-05");
    expect(photosGone(before, [post(0, ["new"]), ...without])).toEqual(["p5"]);
  });

  it("tells two posts of the same moment apart, as the list itself does", () => {
    const now = page(1);
    const last = now.at(-1)!;
    const beside = (id: string) => ({ ...post(90, ["x"], 1, last.created_at), id });
    expect(photosGone([beside("post-00")], now)).toEqual([]);
    expect(photosGone([beside("post-99")], now)).toEqual(["x"]);
  });

  it("are not those of a big post of which the list holds only the first, and are when it holds the whole", () => {
    const before = [post(1, ["a", "b", "c"], 9)];
    expect(photosGone(before, [post(1, ["new", "a", "b"], 10)])).toEqual([]);
    expect(photosGone(before, [post(1, ["a", "c", "d"], 8)])).toEqual(["b"]);
    expect(photosGone(before, [post(1, ["a", "b"], 2)])).toEqual(["c"]);
  });
});
