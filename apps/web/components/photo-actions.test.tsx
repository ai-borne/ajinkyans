import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import type { LikeView } from "@/view-models/use-likes";
import { PhotoActions } from "./photo-actions";

const photoId = "7d3f5a52-0c2e-4f6e-9a55-000000000001";
let view: LikeView;
const likes = { viewOf: vi.fn(() => view), toggle: vi.fn() };

beforeEach(() => {
  view = { liked: false, count: 12 };
  likes.viewOf.mockClear();
  likes.toggle.mockClear();
  window.history.replaceState(null, "");
});

const row = (held = false, tone: "page" | "viewer" = "page") => (
  <PhotoActions photoId={photoId} role="alumnus" held={held} likes={likes} tone={tone} />
);

describe("PhotoActions screen", () => {
  it("is one group, named from the content file, holding Like and Share, each at least 44px tall", () => {
    render(row());
    const group = screen.getByRole("group", { name: copy.likes.actions });
    const like = within(group).getByRole("button", { name: copy.likes.like });
    const share = within(group).getByRole("button", { name: copy.share.open });
    for (const button of [like, share]) expect(button).toHaveClass("min-h-11");
  });

  it("shows this photograph's count and pressed state, and hands a tap on Like over with its id only", async () => {
    view = { liked: true, count: 1 };
    render(row());
    expect(likes.viewOf).toHaveBeenCalledWith(photoId);
    expect(screen.getByText(copy.likes.count(1))).toBeInTheDocument();
    const like = screen.getByRole("button", { name: copy.likes.like });
    expect(like).toHaveAttribute("aria-pressed", "true");
    await userEvent.setup().click(like);
    expect(likes.toggle).toHaveBeenCalledWith(photoId);
  });

  it("opens the one Share sheet for this photograph", async () => {
    render(row(false, "viewer"));
    await userEvent.setup().click(screen.getByRole("button", { name: copy.share.open }));
    expect(screen.getByRole("dialog", { name: copy.share.title })).toBeInTheDocument();
  });

  it("shows no row at all on a held photograph", () => {
    const { container } = render(row(true));
    expect(container).toBeEmptyDOMElement();
    expect(likes.viewOf).not.toHaveBeenCalled();
  });

  it("has no accessibility violations on the page or in the viewer", async () => {
    const { container, rerender } = render(row());
    expect(await axe(container)).toHaveNoViolations();
    rerender(row(false, "viewer"));
    expect(await axe(container)).toHaveNoViolations();
  });
});
