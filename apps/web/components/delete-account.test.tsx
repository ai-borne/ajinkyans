import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

function open() {
  const fake = fakeSupabase({}, { account_deletion_preview: { data: [{ photographs: 2, likes: 5, links: 0, last_admin: false }] } });
  const { Providers } = withProviders(fake.client);
  return render(
    <Providers>
      <DeleteAccount schoolNumber="1204" siteKey="site-key" />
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

  it("passes the accessibility check with the sheet open", async () => {
    const user = userEvent.setup();
    const { container } = open();
    await user.click(screen.getByRole("button", { name: words.open }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(await axe(container)).toHaveNoViolations();
  });
});
