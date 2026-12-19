import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { FamilyLinkAnswer } from "@/lib/family-link-request";
import type { NativeShare, ShareResult } from "@/lib/native-share";
import type { ShareContext } from "@/lib/share-targets";
import { useShareSheet } from "./use-share-sheet";

const origin = "https://ajinkyans.com";
const photoId = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const family = `${origin}/g/token-made-by-the-server`;

let result: ShareResult;
let native: NativeShare & { share: ReturnType<typeof vi.fn>; copy: ReturnType<typeof vi.fn> };
let request: ReturnType<typeof vi.fn<() => Promise<FamilyLinkAnswer>>>;
let open: ReturnType<typeof vi.fn<(url: string, target: string, features: string) => void>>;

beforeEach(() => {
  window.history.replaceState(null, "");
  result = "copied";
  native = { share: vi.fn(async () => result), copy: vi.fn(async () => "copied" as const) };
  request = vi.fn(async () => ({ url: family }));
  open = vi.fn();
});

function sheet(context: ShareContext, role = "alumnus") {
  const hook = renderHook(() => useShareSheet(context, { role }, { native, request, open, origin }));
  act(() => hook.result.current.sheet.show());
  return hook;
}

describe("useShareSheet", () => {
  it("lists the context's options, named from the content file, none busy", () => {
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    expect(hook.current.sheet.open).toBe(true);
    expect(hook.current.title).toBe(copy.share.title);
    expect(hook.current.options.map((option) => option.label)).toEqual([copy.share.membersLink, copy.share.familyLink, copy.share.whatsappBatch]);
    expect(hook.current.options.every((option) => !option.disabled)).toBe(true);
    expect(hook.current.message).toBeNull();
  });

  it("shares the photograph's members page on this site and says when it was copied", async () => {
    const { result: hook } = sheet({ kind: "photo", photoId });
    await act(() => hook.current.choose("members-link"));
    expect(native.share).toHaveBeenCalledWith({ title: copy.brand, url: `${origin}/photo/${photoId}` });
    expect(hook.current.message).toBe(copy.share.copied);
    expect(request).not.toHaveBeenCalled();
  });

  it("says nothing when the system share sheet sent it, or when the member closed it", async () => {
    for (const answer of ["shared", "cancelled"] satisfies ShareResult[]) {
      result = answer;
      const { result: hook, unmount } = sheet({ kind: "archive" });
      await act(() => hook.current.choose("members-link"));
      expect(hook.current.message, answer).toBeNull();
      expect(hook.current.fallbackUrl, answer).toBeNull();
      unmount();
    }
  });

  it("shows the link to copy by hand when copying is blocked", async () => {
    result = "blocked";
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("members-link"));
    expect(hook.current.message).toBe(copy.share.blocked);
    expect(hook.current.fallbackUrl).toBe(`${origin}/batch/1978`);
  });

  it("says it failed when the link is not one it may share", async () => {
    result = "refused";
    const { result: hook } = sheet({ kind: "mine" });
    await act(() => hook.current.choose("members-link"));
    expect(hook.current.message).toBe(copy.share.failed);
  });

  it("is busy while the family link is prepared, then shares it with the family link's own words", async () => {
    let answer: (value: FamilyLinkAnswer) => void = () => undefined;
    request.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result: hook } = sheet({ kind: "archive" });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = hook.current.choose("family-link");
    });
    expect(hook.current.options.find((option) => option.id === "family-link")?.label).toBe(copy.glance.copying);
    expect(hook.current.options.every((option) => option.disabled)).toBe(true);
    await act(async () => {
      answer({ url: family });
      await done;
    });
    expect(native.share).toHaveBeenCalledWith({ title: copy.brand, url: family });
    expect(hook.current.message).toBe(copy.glance.copied);
    expect(hook.current.options.every((option) => !option.disabled)).toBe(true);
  });

  it("shows the family link to copy by hand when copying is blocked, and the server's sentence when it refuses", async () => {
    result = "blocked";
    const { result: hook } = sheet({ kind: "archive" });
    await act(() => hook.current.choose("family-link"));
    expect(hook.current.message).toBe(copy.glance.ready);
    expect(hook.current.fallbackUrl).toBe(family);
    request.mockResolvedValueOnce({ error: copy.glance.failed });
    const second = sheet({ kind: "archive" });
    await act(() => second.result.current.choose("family-link"));
    expect(second.result.current.message).toBe(copy.glance.failed);
    expect(second.result.current.fallbackUrl).toBeNull();
  });

  it("asks the server for the family link once each time the sheet is opened", async () => {
    const { result: hook } = sheet({ kind: "archive" });
    await act(() => hook.current.choose("family-link"));
    await act(() => hook.current.choose("family-link"));
    expect(request).toHaveBeenCalledTimes(1);
    act(() => hook.current.sheet.close());
    await waitFor(() => expect(hook.current.sheet.open).toBe(false));
    expect(hook.current.message).toBeNull();
    act(() => hook.current.sheet.show());
    await act(() => hook.current.choose("family-link"));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith("make");
  });

  it("opens WhatsApp with the batch's invitation, and nothing for the batch on any other option", async () => {
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("whatsapp-batch"));
    expect(open).toHaveBeenCalledTimes(1);
    const [url, target, features] = open.mock.calls[0] as [string, string, string];
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(new URL(url).searchParams.get("text")).toBe(`${copy.share.invite(1978)}\n${origin}/batch/1978`);
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");
    expect(native.share).not.toHaveBeenCalled();
  });

  it("does nothing for an option the context does not offer", async () => {
    const { result: hook } = sheet({ kind: "photo", photoId });
    await act(() => hook.current.choose("whatsapp-batch"));
    expect(open).not.toHaveBeenCalled();
    expect(native.share).not.toHaveBeenCalled();
  });
});
