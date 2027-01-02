import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FINISH_SIGN_OUT_PATH } from "@ajinkyans/core/sign-out";
import { copy, DISCLAIMER } from "@/content/copy";
import type { KeptSignOut } from "@/lib/unfinished-sign-out";
import { axe } from "@/screen-test/axe";
import HomeLayout from "./layout";
import HomePage from "./page";

// The real landing page and the real sign-in form, with only the outside world made up: who is looking (the viewer),
// the environment, the redirect (shown by throwing, as the real one does), Turnstile's script, the network, and
// Supabase's browser client.
const member = { userId: "member-1", email: null, profile: { status: "vouched" }, vouchingEnabled: true, suggestedName: null };
let viewer: Record<string, unknown> | null = null;
let environment: Record<string, string> = {};
const signInWithOAuth = vi.fn();
const fetchMock = vi.fn();
const turnstile = { render: vi.fn(), execute: vi.fn(), reset: vi.fn(), remove: vi.fn() };
let challengePassed: (token: string) => void = () => undefined;

vi.mock("@/lib/viewer", () => ({ getSignedIn: async () => viewer }));
let signOut: KeptSignOut = "none";
vi.mock("@/lib/unfinished-sign-out", () => ({ keptSignOut: async () => signOut }));
vi.mock("@/lib/env", () => ({ workerEnv: () => environment }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/lib/browser-client", () => ({ browserClient: () => ({ auth: { signInWithOAuth } }) }));
// The counts have their own page test (home-counts.test.tsx), on the real server reader; here there is no answer.
vi.mock("@/lib/public-facts-server", () => ({ readPublicCounts: async () => null }));

beforeEach(() => {
  viewer = null;
  signOut = "none";
  environment = { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "public-anon-key", TURNSTILE_SITE_KEY: "site-key" };
  signInWithOAuth.mockResolvedValue({ error: null });
  fetchMock.mockResolvedValue({ ok: true });
  turnstile.render.mockImplementation((_host: HTMLElement, options: { callback: (token: string) => void }) => {
    challengePassed = options.callback;
    return "widget-1";
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("turnstile", turnstile);
  Object.defineProperty(window, "turnstile", { value: turnstile, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  Reflect.deleteProperty(window, "turnstile");
});

async function open() {
  return render(await HomePage());
}

/** Presses the button and waits for the check to start: its script comes after the press, a moment later on a slow machine. */
async function pressAndCheck(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: copy.login.continue.google }));
  await waitFor(() => expect(turnstile.execute).toHaveBeenCalled());
}

describe("landing page", () => {
  it("tells a member whose sign-out could not be finished everywhere, and says nothing of it to anyone else", async () => {
    const { unmount } = await open();
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    signOut = "lost";
    const lost = await open();
    expect(screen.queryByRole("status")).toBeNull();
    // It is thrown away all the same, which only an answer of the server's can do.
    await waitFor(() => expect(fetchMock.mock.calls.map(([path]) => path)).toContain(FINISH_SIGN_OUT_PATH));
    lost.unmount();
    signOut = "unfinished";
    await open();
    expect(screen.getByRole("status")).toHaveTextContent(copy.unfinishedSignOut.waiting);
  });

  it("shows the title, then the button, then the one line", async () => {
    await open();
    const inOrder = [
      screen.getByRole("heading", { level: 1, name: copy.home.title }),
      screen.getByRole("button", { name: copy.login.continue.google }),
      screen.getByText(copy.home.line),
    ];
    for (const [index, element] of inOrder.slice(1).entries()) {
      expect(inOrder[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING, element.textContent!).toBeTruthy();
    }
  });

  it("never tells a visitor the archive has no photographs", async () => {
    const { container } = await open();
    expect(container.textContent).not.toMatch(/no photographs|photographs yet/i);
  });

  it("sends a signed-in member straight to their own page, in one hop, before drawing anything", async () => {
    viewer = member;
    await expect(HomePage()).rejects.toThrow("redirect:/archive");
  });

  it("opens on the fort illustration, named and described by the copy file", async () => {
    await open();
    expect(screen.getByRole("img", { name: copy.home.art.title })).toHaveAccessibleDescription(copy.home.art.description);
  });

  it("shows no counts line when the database gave no answer", async () => {
    const { container } = await open();
    expect(container.querySelector("[data-landing-counts]")).toBeNull();
  });

  // Sunil's choice: his own short line here. The full notice stays under every other public page (site-footer.test.tsx).
  it("has its own short line in the footer in place of the independence notice, beside the rules and privacy links", async () => {
    render(<HomeLayout>{await HomePage()}</HomeLayout>);
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByText(copy.home.notice)).toBeInTheDocument();
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    for (const name of [copy.footer.rules, copy.footer.privacy]) expect(footer.getByRole("link", { name })).toBeInTheDocument();
  });

  it("passes the accessibility check", async () => {
    const { container } = await open();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("landing page sign-in", () => {
  it("offers one sign-in button, ready to use when the keys are there", async () => {
    await open();
    expect(screen.getByRole("button", { name: copy.login.continue.google })).toBeEnabled();
  });

  it("starts the Turnstile check when pressed, then opens Google once the check has passed", async () => {
    const user = userEvent.setup();
    await open();
    await pressAndCheck(user);
    expect(turnstile.render).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ sitekey: "site-key", action: "login", execution: "execute" }));
    expect(turnstile.execute).toHaveBeenCalledWith("widget-1");
    expect(screen.getByRole("button", { name: copy.login.opening.google })).toBeDisabled();
    expect(signInWithOAuth).not.toHaveBeenCalled();

    challengePassed("turnstile-token");
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/auth/turnstile");
    expect(JSON.parse(init.body as string)).toEqual({ token: "turnstile-token", action: "login" });
    expect(signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({ provider: "google" }));
  });

  it("says so in words, and lets the visitor try again, when the check is refused", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const user = userEvent.setup();
    await open();
    await pressAndCheck(user);
    challengePassed("turnstile-token");
    expect(await screen.findByRole("alert")).toHaveTextContent(copy.login.checkFailed);
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: copy.login.continue.google })).toBeEnabled();
  });

  it("cannot be pressed when the sign-in keys are missing", async () => {
    environment = { TURNSTILE_SITE_KEY: "site-key" };
    await open();
    expect(screen.getByRole("button", { name: copy.login.continue.google })).toBeDisabled();
  });

  it("says the check is missing, instead of hiding it, when there is no Turnstile site key", async () => {
    environment = { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "public-anon-key" };
    await open();
    expect(screen.getByText(copy.turnstile.missing)).toBeInTheDocument();
  });

  it("hands the page only the project address and the public key, never a secret", async () => {
    environment = { ...environment, SUPABASE_SERVICE_ROLE_KEY: "never-in-a-page", TURNSTILE_SECRET: "never-in-a-page" };
    const { container } = await open();
    expect(container.innerHTML).not.toContain("never-in-a-page");
  });
});
