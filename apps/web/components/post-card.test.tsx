import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { cardId, photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { memberImages } from "@/view-models/photo-images";
import { photoAlt } from "@/view-models/photograph-caption";
import { memberPostWords, postCardModel } from "@/view-models/post-card";
import { PostCard } from "./post-card";

const WIDTH = 400;
const upright = photoCard(cardId(1), { width: 1800, height: 2400, capture_year: 1998 });
const second = photoCard(cardId(2), { capture_on: "2001-05-01", capture_year: 2001 });
const alt = copy.archive.alt("21 Jun 1998");

function card(cards = [upright], over: Partial<React.ComponentProps<typeof PostCard>> = {}, count = cards.length) {
  const post = postOf(cards, { caption: "The relay team", tagged_usernames: ["Anil", "Suresh"], photo_count: count });
  const [onOpen, onReach] = [vi.fn(), vi.fn()];
  const view = render(
    <ul>
      <PostCard
        post={postCardModel(post, memberImages)}
        wordsFor={(photo) => memberPostWords(post, photo)}
        altFor={photoAlt}
        actionsFor={(photo) => <button>{`like ${photo.id}`}</button>}
        onOpen={onOpen}
        onReach={onReach}
        {...over}
      />
    </ul>,
  );
  const track = view.container.querySelector<HTMLElement>(".post-track")!;
  Object.defineProperty(track, "clientWidth", { value: WIDTH });
  // What the browser does with a swipe: it moves the row along and says so.
  const swipeTo = (index: number) => {
    track.scrollLeft = index * WIDTH;
    fireEvent.scroll(track);
  };
  return { ...view, onOpen, onReach, track, swipeTo, words: memberPostWords(post, upright) };
}

describe("PostCard screen", () => {
  it("says who and what, shows the photograph, then the caption, who is in it and what can be done, in that order", () => {
    const { words } = card();
    const order = [words.header, words.detail].map((text) => screen.getByText(text));
    order.push(screen.getByRole("img", { name: alt }), screen.getByText(words.caption!), screen.getByText(words.tagged!), screen.getByText(`like ${upright.id}`));
    order.slice(1).forEach((node, index) => expect(order[index]!.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });

  it("shows the whole photograph, never cropped, in a box of the first one's shape that is there before the picture", () => {
    const { track } = card([upright, second]);
    for (const picture of screen.getAllByRole("img")) expect(picture).toHaveClass("object-contain");
    const [width, height] = track.style.aspectRatio.split("/").map(Number);
    expect(width! / height!).toBeCloseTo(1800 / 2400);
  });

  it("opens the photograph in the viewer, which gives the focus back to it", async () => {
    const { onOpen } = card();
    const picture = screen.getByRole("button", { name: alt });
    expect(picture).toHaveAttribute("data-photo-id", upright.id);
    await userEvent.setup().click(picture);
    expect(onOpen).toHaveBeenCalledWith(upright.id);
  });

  it("shows one photograph with no dots, no count and nothing to swipe to", () => {
    const { container } = card();
    expect(container.querySelector("[data-post-dots]")).toBeNull();
    expect(screen.queryByText(copy.post.place(1, 1))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.archive.next })).not.toBeInTheDocument();
  });

  it("draws no empty line where there is nothing to say, and no row where nothing can be done", async () => {
    const { container } = card([upright], { wordsFor: () => ({ avatar: null, header: "", detail: "", caption: null, tagged: null, byline: "" }), actionsFor: undefined });
    expect(container.querySelector("p")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PostCard with several photographs", () => {
  it("is one card with the caption once, a dot for each photograph and which one is on the screen", async () => {
    const { container } = card([upright, second]);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByText("The relay team")).toHaveLength(1);
    expect(screen.getByText(copy.post.place(1, 2))).toBeInTheDocument();
    expect([...container.querySelectorAll("[data-post-dots] > *")].map((dot) => dot.hasAttribute("data-on"))).toEqual([true, false]);
    expect(screen.getByRole("group", { name: copy.post.photographs(2) })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("follows a swipe: the count, the dot, the year and the Like are the photograph's on the screen", () => {
    const { container, swipeTo } = card([upright, second]);
    expect(screen.getByText(`like ${upright.id}`)).toBeInTheDocument();
    swipeTo(1);
    expect(screen.getByText(copy.post.place(2, 2))).toBeInTheDocument();
    expect([...container.querySelectorAll("[data-post-dots] > *")].map((dot) => dot.hasAttribute("data-on"))).toEqual([false, true]);
    expect(screen.getByText("Sports · 2001")).toBeInTheDocument();
    expect(screen.getByText(`like ${second.id}`)).toBeInTheDocument();
    expect(screen.queryByText(`like ${upright.id}`)).not.toBeInTheDocument();
  });

  it("asks for the rest as soon as the member goes on, and holds a place for each until it comes", () => {
    const { container, onReach, swipeTo } = card([upright, second], {}, 12);
    expect(container.querySelectorAll("[data-slide-to-come]")).toHaveLength(10);
    swipeTo(0);
    expect(onReach).not.toHaveBeenCalled();
    swipeTo(0.2);
    expect(onReach).toHaveBeenCalled();
    swipeTo(5);
    expect(screen.getByText(copy.post.place(6, 12))).toBeInTheDocument();
    expect(screen.queryByText(/^like /)).not.toBeInTheDocument();
  });

  it("has a button either way for a mouse, none past either end", () => {
    const { track, swipeTo } = card([upright, second]);
    track.scrollTo = vi.fn() as never;
    expect(screen.queryByRole("button", { name: copy.archive.previous })).not.toBeInTheDocument();
    act(() => screen.getByRole("button", { name: copy.archive.next }).click());
    expect(track.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: WIDTH }));
    swipeTo(1);
    expect(screen.queryByRole("button", { name: copy.archive.next })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.archive.previous })).toBeInTheDocument();
  });

  it("says a held photograph is waiting only while it is the one on the screen", () => {
    const { swipeTo } = card([upright, { ...second, held: true }]);
    expect(screen.queryByText(copy.archive.waitingForReview)).not.toBeInTheDocument();
    swipeTo(1);
    expect(screen.getByText(copy.archive.waitingForReview)).toBeInTheDocument();
  });
});
