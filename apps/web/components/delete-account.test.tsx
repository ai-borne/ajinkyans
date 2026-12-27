import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLE_BY_HAND } from "@/content/contact";
import { copy } from "@/content/copy";
import { DELETE_ACCOUNT_ACTION, requestAccountDeletion } from "@/lib/account-delete-request";
import { axe } from "@/screen-test/axe";
import { fakeSupabase, withProviders } from "@/screen-test/fake-supabase";
import { DeleteAccount } from "./delete-account";

// The Settings entry with its real view-model and sheet. Turnstile stands in by passing at once, and the server is not
// asked: the request is replaced, so the test can see exactly what would be sent.
vi.mock("@/lib/account-delete-request", async () => ({
  ...(await vi.importActual<typeof import("@/lib/account-delete-request")>("@/lib/account-delete-request")),
  requestAccountDeletion: vi.fn(),
  requestAppleOff: vi.fn(async () => ({ error: "refused" })),
}));
const turnstile = vi.hoisted(() => ({ actions: [] as string[] }));
vi.mock("./turnstile-field", () => ({
  TurnstileField: ({ action, onToken }: { action: string; onToken: (token: string) => void }) => {
    useEffect(() => {
      turnstile.actions.push(action);
      onToken("human-token");
    }, [action, onToken]);
    return <p>turnstile check</p>;
  },
}));

const words = copy.settings.deleteAccount;

function open(props: Partial<ComponentProps<typeof DeleteAccount>> = {}) {
  const fake = fakeSupabase({}, { account_deletion_preview: { data: [{ photographs: 2, likes: 5, links: 0, last_admin: false }] } });
  const { Providers } = withProviders(fake.client);
  return render(
    <Providers>
      <DeleteAccount schoolNumber="1204" siteKey="site-key" {...props} />
    </Providers>,
  );
}

beforeEach(() => {
  turnstile.actions = [];
  vi.mocked(requestAccountDeletion).mockReset();
  vi.mocked(requestAccountDeletion).mockResolvedValue({ error: words.failed });
});

describe("DeleteAccount in Settings", () => {
  it("opens the sheet from its button, with the counts, and enables delete only once the number matches", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: words.open }));
    const dialog = screen.getByRole("dialog", { name: words.title });
    await waitFor(() => expect(within(dialog).getAllByRole("listitem")[0]).toHaveTextContent(words.photographs(2)));
    expect(turnstile.actions).toContain(DELETE_ACCOUNT_ACTION);
    const confirm = within(dialog).getByRole("button", { name: words.confirm });
    const field = within(dialog).getByRole("textbox", { name: words.confirmLabel });
    await user.type(field, "120");
    expect(confirm).toBeDisabled();
    await user.type(field, "5");
    expect(confirm).toBeDisabled();
    await user.clear(field);
    await user.type(field, "1204");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(requestAccountDeletion).toHaveBeenCalledWith(
      { schoolNumber: "1204", turnstileToken: "human-token" },
      { onProgress: expect.any(Function) },
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(words.failed);
  });

  describe("for a member with Apple connected", () => {
    const apple = words.apple;

    it("asks for Apple first, and shows nothing to delete with until that is done", async () => {
      const user = userEvent.setup();
      const { container } = open({ apple: true });
      await user.click(screen.getByRole("button", { name: words.open }));
      expect(await screen.findByText(apple.explain)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: words.confirm })).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
      await user.click(screen.getByRole("button", { name: apple.confirm }));
      // Apple could not be reached: it says so, and can be pressed again.
      expect(await screen.findByRole("alert")).toHaveTextContent("refused");
      expect(screen.getByRole("button", { name: apple.confirm })).toBeEnabled();
    });

    it("opens again by itself when they are back, ready to delete once Apple's sign-in is off", async () => {
      open({ apple: true, back: "appleOff" });
      expect(await screen.findByText(apple.back.appleOff)).toBeInTheDocument();
      expect(await screen.findByRole("button", { name: words.confirm })).toBeInTheDocument();
    });

    it("says what went wrong at Apple, and lets the member try again", async () => {
      for (const how of ["appleNotOff", "appleOther", "appleStopped"] as const) {
        const { unmount } = open({ apple: true, back: how });
        expect(await screen.findByRole("alert")).toHaveTextContent(apple.back[how]);
        expect(screen.getByRole("button", { name: apple.confirm })).toBeEnabled();
        unmount();
      }
    });

    it("lets a member go who can no longer use that Apple account, and says how to remove it by hand", async () => {
      const user = userEvent.setup();
      open({ apple: true });
      await user.click(screen.getByRole("button", { name: words.open }));
      await user.click(await screen.findByRole("button", { name: apple.unable }));
      expect(screen.getByRole("link", { name: apple.byHandLink })).toHaveAttribute("href", APPLE_BY_HAND);
      await user.type(screen.getByRole("textbox", { name: words.confirmLabel }), "1204");
      await user.click(screen.getByRole("button", { name: words.confirm }));
      expect(requestAccountDeletion).toHaveBeenCalledWith({ schoolNumber: "1204", turnstileToken: "human-token", withoutApple: true }, expect.anything());
    });

    it("goes back to Apple's step when the server says it is still on", async () => {
      vi.mocked(requestAccountDeletion).mockResolvedValue({ error: apple.again, appleFirst: true });
      const user = userEvent.setup();
      open({ apple: true, back: "appleOff" });
      await user.type(await screen.findByRole("textbox", { name: words.confirmLabel }), "1204");
      await user.click(screen.getByRole("button", { name: words.confirm }));
      expect(await screen.findByRole("alert")).toHaveTextContent(apple.again);
      expect(screen.getByRole("button", { name: apple.confirm })).toBeInTheDocument();
    });
  });

  it("does not open by itself after a visit that was about something else", () => {
    open({ back: "connected" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("passes the accessibility check with the sheet open", async () => {
    const user = userEvent.setup();
    const { container } = open();
    await user.click(screen.getByRole("button", { name: words.open }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(await axe(container)).toHaveNoViolations();
  });
});
