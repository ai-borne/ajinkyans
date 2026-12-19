import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "@/lib/theme";
import { useTheme } from "./use-theme";

const root = () => document.documentElement;

beforeEach(() => {
  window.localStorage.clear();
  root().removeAttribute(THEME_ATTRIBUTE);
});

afterEach(() => {
  root().removeAttribute(THEME_ATTRIBUTE);
});

describe("useTheme", () => {
  it("starts on System when nothing is saved, and leaves the page alone", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe("system");
    expect(root().hasAttribute(THEME_ATTRIBUTE)).toBe(false);
  });

  it("shows the choice saved on this device", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe("dark");
  });

  it("ignores a saved value it does not know", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe("system");
  });

  it("applies and saves Dark, then Light", () => {
    const { result } = renderHook(() => useTheme());
    act(() => result.current.setChoice("dark"));
    expect(result.current.choice).toBe("dark");
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    act(() => result.current.setChoice("light"));
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("goes back to the phone's own setting on System: attribute off, saved choice cleared", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    root().setAttribute(THEME_ATTRIBUTE, "dark");
    const { result } = renderHook(() => useTheme());
    act(() => result.current.setChoice("system"));
    expect(result.current.choice).toBe("system");
    expect(root().hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it("follows a change made in another tab", () => {
    const { result } = renderHook(() => useTheme());
    act(() => {
      window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "dark" }));
    });
    expect(result.current.choice).toBe("dark");
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });

  it("ignores storage changes to other keys", () => {
    const { result } = renderHook(() => useTheme());
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "something-else", newValue: "dark" }));
    });
    expect(result.current.choice).toBe("system");
  });

  it("still switches the page when the browser blocks storage, and does not throw", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe("system");
    act(() => result.current.setChoice("dark"));
    expect(result.current.choice).toBe("dark");
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("dark");
  });

  it("stops listening for storage changes when it goes away", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    renderHook(() => useTheme()).unmount();
    expect(remove).toHaveBeenCalledWith("storage", expect.any(Function));
  });
});
