import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { SignOutOutcome } from "@ajinkyans/core/sign-out";
import { askToFinishSignOut } from "@/lib/sign-out-request";
import { axe } from "@/screen-test/axe";
import { held } from "@/screen-test/fake-supabase";
import { UnfinishedSignOut } from "./unfinished-sign-out";

vi.mock("@/lib/sign-out-request", () => ({ askToFinishSignOut: vi.fn() }));
const words = copy.unfinishedSignOut;
beforeEach(() => void vi.mocked(askToFinishSignOut).mockReset());

describe("after a sign-out that could not be finished everywhere", () => {
  it("says so at once, tries again by itself, and says when it is done", async () => {
    const trying = held<SignOutOutcome | null>();
    vi.mocked(askToFinishSignOut).mockReturnValue(trying.promise);
    const { container } = render(<UnfinishedSignOut words={words} />);
    expect(screen.getByRole("status")).toHaveTextContent(words.waiting);
    expect(askToFinishSignOut).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
    await act(async () => trying.release("finished"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(words.done));
    expect(screen.queryByText(words.waiting)).toBeNull();
  });

  it.each(["unfinished", null] as const)("goes on saying so when it still cannot be done (%s)", async (outcome) => {
    vi.mocked(askToFinishSignOut).mockResolvedValue(outcome);
    render(<UnfinishedSignOut words={words} />);
    await act(async () => undefined);
    expect(screen.getByRole("status")).toHaveTextContent(words.waiting);
  });

  it.each(["lost", "none"] as const)("says nothing about other devices when nobody knows how it ended (%s)", async (outcome) => {
    vi.mocked(askToFinishSignOut).mockResolvedValue(outcome);
    const { container } = render(<UnfinishedSignOut words={words} />);
    await act(async () => undefined);
    expect(container).toBeEmptyDOMElement();
  });

  it("asks and says nothing from the start when the server knows that it cannot be finished", async () => {
    vi.mocked(askToFinishSignOut).mockReturnValue(new Promise(() => undefined));
    const { container } = render(<UnfinishedSignOut words={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(askToFinishSignOut).toHaveBeenCalledTimes(1);
  });
});
