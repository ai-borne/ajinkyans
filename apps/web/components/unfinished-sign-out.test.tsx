import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { askToFinishSignOut } from "@/lib/sign-out-request";
import { axe } from "@/screen-test/axe";
import { held } from "@/screen-test/fake-supabase";
import { UnfinishedSignOut } from "./unfinished-sign-out";

vi.mock("@/lib/sign-out-request", () => ({ askToFinishSignOut: vi.fn() }));
const words = copy.unfinishedSignOut;
beforeEach(() => vi.mocked(askToFinishSignOut).mockReset());

describe("after a sign-out that could not be finished everywhere", () => {
  it("says so at once, tries again by itself, and says when it is done", async () => {
    const trying = held<boolean>();
    vi.mocked(askToFinishSignOut).mockReturnValue(trying.promise);
    const { container } = render(<UnfinishedSignOut words={words} />);
    expect(screen.getByRole("status")).toHaveTextContent(words.waiting);
    expect(askToFinishSignOut).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
    await act(async () => trying.release(true));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(words.done));
    expect(screen.queryByText(words.waiting)).toBeNull();
  });

  it("goes on saying so when it still cannot be done", async () => {
    vi.mocked(askToFinishSignOut).mockResolvedValue(false);
    render(<UnfinishedSignOut words={words} />);
    await act(async () => undefined);
    expect(screen.getByRole("status")).toHaveTextContent(words.waiting);
  });
});
