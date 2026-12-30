import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { readChoices, saveChoices } from "@/lib/notification-choices-request";
import { axe } from "@/screen-test/axe";
import { withProviders } from "@/screen-test/fake-supabase";
import { useNotificationChoices } from "@/view-models/use-notification-choices";
import { EmailsSetting } from "./emails-setting";

// The page and its view-model together. Only the server's answers are made up.
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/notification-choices-request", () => ({ readChoices: vi.fn(), saveChoices: vi.fn() }));
const words = copy.settings.emails;
const theSwitch = () => screen.getByRole("switch", { name: words.tag });

function open() {
  const { Providers } = withProviders(null);
  return render(<EmailsSetting />, { wrapper: Providers });
}

beforeEach(() => {
  vi.mocked(readChoices).mockReset().mockResolvedValue({ tagEmail: true });
  vi.mocked(saveChoices).mockReset().mockImplementation(async (choices) => choices);
  vi.mocked(toast.error).mockClear();
});

describe("Emails, in Settings", () => {
  it("shows the switch as the server has it, and says that the bell stays", async () => {
    open();
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    expect(theSwitch()).toBeChecked();
    expect(theSwitch()).toHaveAccessibleDescription(words.bell);
  });

  it("cannot be switched, and does not look on, until the server has said which it is", async () => {
    vi.mocked(readChoices).mockReturnValue(new Promise(() => undefined));
    open();
    expect(theSwitch()).toBeDisabled();
    expect(theSwitch()).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent(words.loading);
  });

  it("is switched off by a tap or from the keyboard, and saved each time", async () => {
    const user = userEvent.setup();
    open();
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    await user.click(theSwitch());
    await waitFor(() => expect(theSwitch()).not.toBeChecked());
    expect(saveChoices).toHaveBeenLastCalledWith({ tagEmail: false });
    theSwitch().focus();
    await user.keyboard(" ");
    await waitFor(() => expect(theSwitch()).toBeChecked());
    expect(saveChoices).toHaveBeenLastCalledWith({ tagEmail: true });
  });

  it("goes back, and says so, when it could not be saved", async () => {
    vi.mocked(saveChoices).mockRejectedValue(new Error(words.saveFailed));
    open();
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    await userEvent.setup().click(theSwitch());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(words.saveFailed));
    expect(theSwitch()).toBeChecked();
    expect(theSwitch()).toBeEnabled();
  });

  it("sends one change at a time, however quickly it is tapped", async () => {
    let finish = () => undefined as void;
    vi.mocked(saveChoices).mockImplementation((choices) => new Promise((resolve) => (finish = () => resolve(choices))));
    open();
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    const user = userEvent.setup();
    await user.click(theSwitch());
    expect(theSwitch()).toBeDisabled();
    await user.click(theSwitch());
    expect(saveChoices).toHaveBeenCalledTimes(1);
    expect(theSwitch()).not.toBeChecked();
    await act(async () => finish());
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    expect(theSwitch()).not.toBeChecked();
  });

  it("sends one change even when it is asked for twice before the page has drawn", async () => {
    vi.mocked(saveChoices).mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useNotificationChoices(), { wrapper: withProviders(null).Providers });
    await waitFor(() => expect(result.current.canSwitch).toBe(true));
    act(() => {
      result.current.setTagEmail(false);
      result.current.setTagEmail(true);
    });
    await waitFor(() => expect(saveChoices).toHaveBeenCalled());
    expect(vi.mocked(saveChoices).mock.calls).toEqual([[{ tagEmail: false }]]);
  });

  it("says so when the choice could not be read, and offers no switch to press by mistake", async () => {
    vi.mocked(readChoices).mockRejectedValue(new Error(words.loadFailed));
    open();
    expect(await screen.findByRole("alert", undefined, { timeout: 5_000 })).toHaveTextContent(words.loadFailed);
    expect(theSwitch()).toBeDisabled();
  });

  it("is large enough to tap, and has no accessibility fault", async () => {
    const { container } = open();
    await waitFor(() => expect(theSwitch()).toBeEnabled());
    expect(theSwitch().closest("label")).toHaveClass("min-h-touch", "w-full");
    expect(await axe(container)).toHaveNoViolations();
  });
});
