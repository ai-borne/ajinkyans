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
  return render(<PhotoManage photoId="photo-1" canRemove={false} {...props} />, { wrapper: Providers });
}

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
