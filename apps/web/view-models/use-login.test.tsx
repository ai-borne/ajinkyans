import type { SignInProvider } from "@ajinkyans/core";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { told } from "@/screen-test/fake-diagnostics";
import { useLogin } from "./use-login";

const signInWithOAuth = vi.fn();
const browserClient = vi.fn(() => ({ auth: { signInWithOAuth } }));
vi.mock("@/lib/browser-client", () => ({ browserClient: (...args: unknown[]) => browserClient(...(args as [])) }));

const config = { url: "https://project.supabase.test", anonKey: "public-anon-key" };
const execute = vi.fn();
const fetchMock = vi.fn();

beforeEach(() => {
  signInWithOAuth.mockResolvedValue({ error: null });
  fetchMock.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// Presses the button, then plays the Turnstile widget: it was asked to run, and it hands back a token.
async function pressAndClear(result: { current: ReturnType<typeof useLogin> }, token = "turnstile-token", provider: SignInProvider = "google") {
  act(() => result.current.onReady({ execute, reset: vi.fn() }));
  act(() => result.current.signIn(provider));
  await act(async () => result.current.onToken(token));
}

describe("useLogin", () => {
  it("is ready when the sign-in keys exist, and not ready when they are missing", () => {
    expect(renderHook(() => useLogin(config)).result.current.ready).toBe(true);
    expect(renderHook(() => useLogin(null)).result.current.ready).toBe(false);
  });

  it("loads nothing from Supabase until the button is pressed", () => {
    renderHook(() => useLogin(config));
    expect(browserClient).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says in words, not in a toast, that the keys are missing", () => {
    const { result } = renderHook(() => useLogin(null));
    act(() => result.current.signIn("google"));
    expect(result.current.error).toBe(copy.login.missingKeys);
    expect(result.current.busy).toBeNull();
  });

  it("runs the Turnstile check when pressed, and is busy until it answers", () => {
    const { result } = renderHook(() => useLogin(config));
    act(() => result.current.onReady({ execute, reset: vi.fn() }));
    act(() => result.current.signIn("google"));
    expect(execute).toHaveBeenCalledOnce();
    expect(result.current.busy).toBe("google");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the token for the login check, then opens Google with the callback address", async () => {
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result);
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/auth/turnstile");
    expect(JSON.parse(init.body as string)).toEqual({ token: "turnstile-token", action: "login" });
    expect(browserClient).toHaveBeenCalledWith(config.url, config.anonKey);
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    expect(result.current.error).toBeNull();
  });

  it("opens Apple the same way, after the same check, when Apple is the one pressed", async () => {
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result, "turnstile-token", "apple");
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({ token: "turnstile-token", action: "login" });
    // The exact address the sign-in service is told to allow, with nothing added to it.
    expect(signInWithOAuth).toHaveBeenCalledWith({ provider: "apple", options: { redirectTo: `${window.location.origin}/auth/callback` } });
    expect(result.current.busy).toBe("apple");
  });

  it("does not open Google when the login check is refused, and says so", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result);
    await waitFor(() => expect(result.current.error).toBe(copy.login.checkFailed));
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(result.current.busy).toBeNull();
  });

  it("stops and says so when the check cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result);
    await waitFor(() => expect(result.current.error).toBe(copy.login.checkFailed));
    expect(result.current.busy).toBeNull();
  });

  it("stops and says so when Turnstile gives no token", async () => {
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result, "");
    expect(result.current.error).toBe(copy.login.checkFailed);
    expect(result.current.busy).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows Google's own message when opening Google fails", async () => {
    signInWithOAuth.mockResolvedValue({ error: { message: "Provider is not enabled" } });
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result);
    await waitFor(() => expect(result.current.error).toBe("Provider is not enabled"));
    expect(result.current.busy).toBeNull();
  });

  it("reports each way a sign-in can fail, once, and nothing when it works", async () => {
    const cases: [() => void, object, string?][] = [
      [() => undefined, { step: "botCheck" }, ""],
      [() => fetchMock.mockResolvedValue({ ok: false, status: 403 }), { step: "request", status: 403 }],
      [() => fetchMock.mockRejectedValue(new TypeError("Load failed")), { step: "request", error: new TypeError("Load failed") }],
      [() => signInWithOAuth.mockResolvedValue({ error: { message: "words", status: 500 } }), { step: "provider", status: 500 }],
    ];
    for (const [arrange, facts, token] of cases) {
      told.forget();
      fetchMock.mockResolvedValue({ ok: true });
      arrange();
      const { result } = renderHook(() => useLogin(config));
      await pressAndClear(result, token);
      await waitFor(() => expect(told.reports).toEqual([{ area: "signIn", ...facts }]));
    }
    told.forget();
    fetchMock.mockResolvedValue({ ok: true });
    signInWithOAuth.mockResolvedValue({ error: null });
    await pressAndClear(renderHook(() => useLogin(config)).result);
    expect(told.reports).toEqual([]);
  });

  it("clears the last message when the button is pressed again", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });
    const { result } = renderHook(() => useLogin(config));
    await pressAndClear(result);
    await waitFor(() => expect(result.current.error).toBe(copy.login.checkFailed));
    act(() => result.current.signIn("google"));
    expect(result.current.error).toBeNull();
    expect(result.current.busy).toBe("google");
  });
});
