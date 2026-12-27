import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { axe } from "@/screen-test/axe";
import { told } from "@/screen-test/fake-diagnostics";
import { fakeSupabase, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { ConnectSignIns } from "./connect-sign-ins";

const words = copy.settings.signIns;
const linkIdentity = vi.fn();

function open(props: Partial<ComponentProps<typeof ConnectSignIns>> = {}, answer: FakeAnswer = {}) {
  const fake = fakeSupabase({}, { ask_sign_in_link: answer });
  Object.assign(fake.client.auth, { linkIdentity });
  const { Providers } = withProviders(fake.client);
  const screenful = render(
    <Providers>
      <ConnectSignIns signIns={["google"]} offered={["google", "apple"]} back={null} {...props} />
    </Providers>,
  );
  return { ...screenful, asked: fake.asked };
}
const apple = () => screen.getByRole("button", { name: words.connect.apple });

beforeEach(() => {
  told.forget();
  linkIdentity.mockReset();
  linkIdentity.mockResolvedValue({ data: {}, error: null });
});

describe("connecting a second sign-in, in Settings", () => {
  it("shows the one in use as connected, and a button for the other", async () => {
    const { container } = open();
    expect(screen.getByText(words.connected)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: words.connect.google })).not.toBeInTheDocument();
    expect(apple()).toHaveClass("touch-target");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("tells the database that the member asked, and only then opens Apple, back to one exact address", async () => {
    const { asked } = open();
    linkIdentity.mockImplementation(async () => (expect(asked).toEqual([["rpc", "ask_sign_in_link", { p_provider: "apple" }]]), { error: null }));
    await userEvent.setup().click(apple());
    await waitFor(() => expect(linkIdentity).toHaveBeenCalledWith({ provider: "apple", options: { redirectTo: `${window.location.origin}/auth/connected` } }));
    expect(screen.getByRole("button", { name: words.connecting })).toBeDisabled();
    expect(told.reports).toEqual([]);
  });

  it("opens nothing when the database refuses, says so, reports it by its code, and can be pressed again", async () => {
    open({}, { error: { code: "42501", message: "words" } });
    await userEvent.setup().click(apple());
    expect(await screen.findByRole("alert")).toHaveTextContent(words.failed);
    expect(linkIdentity).not.toHaveBeenCalled();
    expect(told.reports).toEqual([{ area: "connect", step: "ask", code: "42501" }]);
    expect(apple()).toBeEnabled();
  });

  it("says so, and reports it, when the sign-in service refuses", async () => {
    linkIdentity.mockResolvedValue({ error: { status: 404, code: "manual_linking_disabled", message: "words" } });
    open();
    await userEvent.setup().click(apple());
    expect(await screen.findByRole("alert")).toHaveTextContent(words.failed);
    expect(told.reports).toEqual([{ area: "connect", step: "request", status: 404, code: "manual_linking_disabled" }]);
  });

  it("says how the visit ended, and nothing for one that was about something else", () => {
    const { unmount } = open({ signIns: ["google", "apple"], back: "connected" });
    expect(screen.getByRole("status")).toHaveTextContent(words.back.connected);
    unmount();
    open({ back: "appleOff" });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("is not there while Apple is switched off and not connected, and still shows one that is connected", () => {
    const { container, unmount } = open({ offered: ["google"] });
    expect(container).toBeEmptyDOMElement();
    unmount();
    open({ offered: ["google"], signIns: ["google", "apple"] });
    expect(screen.getAllByText(words.connected)).toHaveLength(2);
  });
});
