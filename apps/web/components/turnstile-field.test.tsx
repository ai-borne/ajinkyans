import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { TurnstileApi } from "@/lib/bot-check";
import { fakeLine } from "@/screen-test/fake-line";
import { LoginForm } from "./login-form";
import { TurnstileField } from "./turnstile-field";

// The field as the screens use it. Only the browser's painting and Cloudflare's script are stand-ins.
const { loadBotCheck, afterPaint, painted } = vi.hoisted(() => {
  const painted: { run: (() => void) | null } = { run: null };
  return {
    painted,
    loadBotCheck: vi.fn(),
    afterPaint: vi.fn((run: () => void) => {
      painted.run = run;
      return () => void (painted.run = null);
    }),
  };
});
vi.mock("@/lib/bot-check", async (original) => ({ ...(await original<object>()), loadBotCheck }));
let line = fakeLine();
vi.mock("@/lib/connection", async (original) => ({ ...(await original<object>()), deviceConnection: () => line.connection }));
vi.mock("@/lib/after-paint", () => ({ afterPaint }));

const signInWithOAuth = vi.fn();
vi.mock("@/lib/browser-client", () => ({ browserClient: () => ({ auth: { signInWithOAuth } }) }));

const supabase = { url: "https://project.supabase.test", anonKey: "public-anon-key" };
let options: Parameters<TurnstileApi["render"]>[1];
const api = {
  render: vi.fn((_host: HTMLElement, given: typeof options) => {
    options = given;
    return "widget";
  }),
  execute: vi.fn(() => options.callback("made-up-token")),
  reset: vi.fn(),
  remove: vi.fn(),
};
let arrive: () => void;
let fail: () => void;
const fetchMock = vi.fn();

beforeEach(() => {
  painted.run = null;
  line = fakeLine();
  api.render.mockClear();
  api.remove.mockClear();
  loadBotCheck.mockReset().mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        arrive = () => resolve(api);
        fail = () => reject(new Error("offline"));
      }),
  );
  signInWithOAuth.mockReset().mockResolvedValue({ error: null });
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = () => screen.getByRole("button");

describe("the bot check", () => {
  it("is asked for only after the page has painted, then drawn once", async () => {
    render(<TurnstileField siteKey="key" action="vouch" onToken={vi.fn()} />);
    expect(loadBotCheck).not.toHaveBeenCalled();
    act(() => painted.run!());
    expect(loadBotCheck).toHaveBeenCalledOnce();
    await act(async () => arrive());
    expect(api.render).toHaveBeenCalledOnce();
  });

  it("is not drawn on a page the visitor has already left, and is taken away with its page", async () => {
    const left = render(<TurnstileField siteKey="key" action="vouch" onToken={vi.fn()} />);
    act(() => painted.run!());
    left.unmount();
    await act(async () => arrive());
    expect(api.render).not.toHaveBeenCalled();

    const stayed = render(<TurnstileField siteKey="key" action="vouch" onToken={vi.fn()} />);
    act(() => painted.run!());
    await act(async () => arrive());
    stayed.unmount();
    expect(api.remove).toHaveBeenCalledWith("widget");
  });

  it("is asked for again when the line is back, if there was none to load it over", async () => {
    render(<TurnstileField siteKey="key" action="upload" onToken={vi.fn()} />);
    act(() => line.goOffline());
    act(() => painted.run!());
    await act(async () => fail());
    painted.run = null;
    act(() => line.comeBack());
    expect(painted.run).not.toBeNull();
    act(() => painted.run!());
    await act(async () => arrive());
    expect(api.render).toHaveBeenCalledOnce();
  });

  it("asks only once by itself where a button asks again", async () => {
    vi.useFakeTimers();
    render(<TurnstileField siteKey="key" action="login" onToken={vi.fn()} />);
    act(() => painted.run!());
    await act(async () => fail());
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(loadBotCheck).toHaveBeenCalledOnce();
  });

  it("says so in words when there is no site key, and asks for nothing", () => {
    render(<TurnstileField siteKey="" action="vouch" onToken={vi.fn()} />);
    expect(screen.getByText(copy.turnstile.missing)).toBeInTheDocument();
    expect(afterPaint).not.toHaveBeenCalled();
  });
});

describe("signing in before the bot check has loaded", () => {
  it("asks for the check at once, holds the tap, and opens Google when the check arrives", async () => {
    render(<LoginForm offers={[{ provider: "google", mark: null, look: "", label: copy.login.continue.google, opening: copy.login.opening.google }]} siteKey="key" supabase={supabase} unfinished={null} />);
    await userEvent.click(button());
    expect(loadBotCheck).toHaveBeenCalled();
    expect(button()).toHaveTextContent(copy.login.opening.google);
    expect(signInWithOAuth).not.toHaveBeenCalled();
    await act(async () => arrive());
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
    // One tap is one check: the widget is not drawn a second time when the button changes.
    expect(api.render).toHaveBeenCalledOnce();
  });

  it("lets go of the button and says so when the check cannot be loaded, and the next tap tries again", async () => {
    render(<LoginForm offers={[{ provider: "google", mark: null, look: "", label: copy.login.continue.google, opening: copy.login.opening.google }]} siteKey="key" supabase={supabase} unfinished={null} />);
    await userEvent.click(button());
    await act(async () => fail());
    expect(screen.getByRole("alert")).toHaveTextContent(copy.login.checkFailed);
    expect(button()).toBeEnabled();
    await userEvent.click(button());
    await act(async () => arrive());
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
  });
});
