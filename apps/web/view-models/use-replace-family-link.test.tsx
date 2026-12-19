import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { FamilyLinkAnswer } from "@/lib/family-link-request";
import type { NativeShare } from "@/lib/native-share";
import { useReplaceFamilyLink } from "./use-replace-family-link";

const url = "https://ajinkyans.com/g/new-token";
let native: NativeShare & { copy: ReturnType<typeof vi.fn> };
let request: ReturnType<typeof vi.fn<() => Promise<FamilyLinkAnswer>>>;

beforeEach(() => {
  native = { share: vi.fn(), copy: vi.fn(async () => "copied" as const) };
  request = vi.fn(async () => ({ url }));
});

describe("useReplaceFamilyLink", () => {
  it("asks the admins' route for a new link, is busy meanwhile, and copies it", async () => {
    let answer: (value: FamilyLinkAnswer) => void = () => undefined;
    request.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useReplaceFamilyLink({ native, request }));
    expect(result.current.busy).toBe(false);
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.replace();
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      answer({ url });
      await done;
    });
    expect(request).toHaveBeenCalledWith("replace");
    expect(native.copy).toHaveBeenCalledWith(url);
    expect(result.current.busy).toBe(false);
    expect(result.current.message).toBe(copy.glance.replaced);
    expect(result.current.fallbackUrl).toBeNull();
  });

  it("shows the new link to copy by hand when copying is blocked", async () => {
    native.copy.mockResolvedValueOnce("blocked");
    const { result } = renderHook(() => useReplaceFamilyLink({ native, request }));
    await act(() => result.current.replace());
    expect(result.current.message).toBe(copy.glance.ready);
    expect(result.current.fallbackUrl).toBe(url);
  });

  it("passes on the server's sentence when it refuses, and copies nothing", async () => {
    request.mockResolvedValueOnce({ error: "Not allowed" });
    const { result } = renderHook(() => useReplaceFamilyLink({ native, request }));
    await act(() => result.current.replace());
    expect(result.current.message).toBe("Not allowed");
    expect(native.copy).not.toHaveBeenCalled();
  });

  it("says it failed when the server's link is not one it may copy", async () => {
    native.copy.mockResolvedValueOnce("refused");
    const { result } = renderHook(() => useReplaceFamilyLink({ native, request }));
    await act(() => result.current.replace());
    expect(result.current.message).toBe(copy.glance.failed);
    expect(result.current.fallbackUrl).toBeNull();
  });
});
