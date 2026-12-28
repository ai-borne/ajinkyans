import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import { PhotoManage } from "./photo-manage";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset().mockImplementation(async () => Response.json({ ok: true }))));
afterEach(() => vi.unstubAllGlobals());

const removable = (over = {}) => ({ id: "post-1", count: 5, photoIds: ["photo-1"], onRemoved: vi.fn(), ...over });
function manage(props: Partial<React.ComponentProps<typeof PhotoManage>>) {
  const { Providers } = withProviders(fakeSupabase().client);
  return render(<PhotoManage photoId="photo-1" tagged={[]} canRemove={false} {...props} />, { wrapper: Providers });
}

describe("PhotoManage screen, tagging", () => {
  const box = () => screen.getByRole("textbox", { name: copy.photo.tagLabel });
  async function tag(user: ReturnType<typeof userEvent.setup>, typed: string, saved: string[], skipped: string[] = []) {
    fetchMock.mockImplementation(async () => Response.json({ saved, skipped }));
    await user.type(box(), typed);
    await user.click(screen.getByRole("button", { name: copy.photo.tag }));
    await waitFor(() => expect(box()).toHaveValue(""));
  }

  it("shows who is tagged above the box, a number where no member has it, and says when nobody is", async () => {
    const { container, rerender } = manage({ tagged: ["Mira", "1204"] });
    expect(screen.getByText("Tagged: 1204, Mira")).toBeInTheDocument();
    expect(screen.queryByText("Nobody is tagged yet.")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    rerender(<PhotoManage photoId="photo-1" tagged={[]} canRemove={false} />);
    expect(screen.getByText("Nobody is tagged yet.")).toBeInTheDocument();
  });

  it("keeps a number that was just saved there at once, and gives it its name when the photograph is read again", async () => {
    const user = userEvent.setup();
    const { rerender } = manage({ tagged: ["Mira"] });
    await tag(user, "1204, 1188", ["1188", "1204"]);
    expect(screen.getByText("Tagged: 1188, 1204, Mira")).toBeInTheDocument();
    await tag(user, "7", ["7"], ["1204"]);
    expect(screen.getByText("Tagged: 1188, 1204, 7, Mira")).toBeInTheDocument();
    rerender(<PhotoManage photoId="photo-1" tagged={["1188", "7", "Anil", "Mira"]} canRemove={false} />);
    expect(screen.getByText("Tagged: 1188, 7, Anil, Mira")).toBeInTheDocument();
  });

  it("does not carry a number over to the next photograph, and shows none that was refused", async () => {
    const user = userEvent.setup();
    const { rerender } = manage({});
    await tag(user, "1204", ["1204"]);
    rerender(<PhotoManage photoId="photo-2" tagged={[]} canRemove={false} />);
    expect(screen.getByText("Nobody is tagged yet.")).toBeInTheDocument();
    fetchMock.mockImplementation(async () => Response.json({ error: "Full" }, { status: 400 }));
    // The typing helper does not see a form's own reset, so it is told.
    await user.clear(box());
    await user.type(box(), "1190");
    await user.click(screen.getByRole("button", { name: copy.photo.tag }));
    await waitFor(() => expect(screen.getByRole("button", { name: copy.photo.tag })).toBeEnabled());
    expect(box()).toHaveValue("1190");
    expect(screen.getByText("Nobody is tagged yet.")).toBeInTheDocument();
  });
});

describe("PhotoManage screen, removing a post", () => {
  it("asks once, with how many photographs go, before anything is removed", async () => {
    const user = userEvent.setup();
    const post = removable();
    const { container } = manage({ post });
    await user.click(screen.getByRole("button", { name: copy.post.remove }));
    expect(screen.getByText(copy.post.removeAsk(5))).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: copy.review.removeYes }));
    await waitFor(() => expect(post.onRemoved).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(["/api/v1/posts/post-1/delete"]);
  });

  it("removes nothing when the member changes their mind", async () => {
    const user = userEvent.setup();
    manage({ post: removable() });
    await user.click(screen.getByRole("button", { name: copy.post.remove }));
    await user.click(screen.getByRole("button", { name: copy.review.cancel }));
    expect(screen.getByRole("button", { name: copy.post.remove })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers it only where the page hands a post over", () => {
    manage({});
    expect(screen.queryByRole("button", { name: copy.post.remove })).not.toBeInTheDocument();
  });
});

describe("PhotoManage screen, removing one photograph", () => {
  const remove = () => screen.getByRole("button", { name: copy.photo.remove });

  it("asks first too, and puts the question where a screen reader and the keyboard now are", async () => {
    const user = userEvent.setup();
    const onRemoved = vi.fn();
    manage({ canRemove: true, onRemoved });
    await user.click(remove());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(copy.review.removeAsk)).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
  });

  it("gives the focus back to the button when the member changes their mind, but does not take it before", async () => {
    const user = userEvent.setup();
    manage({ canRemove: true });
    expect(remove()).not.toHaveFocus();
    await user.click(remove());
    await user.click(screen.getByRole("button", { name: copy.review.cancel }));
    expect(remove()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
