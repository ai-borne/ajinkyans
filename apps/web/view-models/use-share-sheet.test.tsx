import { act, renderHook, waitFor } from "@testing-library/react";
import { SHARE_LINK_HOURS } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import type { NativeShare, PhotoShareResult, ShareResult } from "@/lib/native-share";
import type { ShareLinkAnswer } from "@/lib/share-link-request";
import type { ShareContext } from "@/lib/share-targets";
import { useShareSheet } from "./use-share-sheet";

const origin = "https://ajinkyans.com";
const photoId = "7f9c2a52-1d6e-4c1b-9a51-2f3b8c0d4e11";
const updatedAt = "2026-12-01T00:00:00Z";
const family = `${origin}/s/token-made-by-the-server`;
const file = new File([new Uint8Array([1])], "ajinkyans-photograph.webp", { type: "image/webp" });

let result: ShareResult;
let photoResult: PhotoShareResult;
let native: NativeShare & { share: ReturnType<typeof vi.fn>; copy: ReturnType<typeof vi.fn>; sharePhoto: ReturnType<typeof vi.fn> };
let request: ReturnType<typeof vi.fn<(year: number) => Promise<ShareLinkAnswer>>>;
let loadPhoto: ReturnType<typeof vi.fn<(photo: { photoId: string; updatedAt: string | null }) => Promise<File | null>>>;
let open: ReturnType<typeof vi.fn<(url: string, target: string, features: string) => void>>;

beforeEach(() => {
  window.history.replaceState(null, "");
  result = "copied";
  photoResult = "shared";
  native = { share: vi.fn(async () => result), copy: vi.fn(async () => "copied" as const), sharePhoto: vi.fn(async () => photoResult) };
  request = vi.fn(async () => ({ url: family }));
  loadPhoto = vi.fn(async () => file);
  open = vi.fn();
});

function sheet(context: ShareContext, role = "alumnus") {
  const hook = renderHook(() => useShareSheet(context, { role }, { native, request, loadPhoto, open, origin }));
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
    const { result: hook } = sheet({ kind: "photo", photoId, updatedAt });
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

  it("shows the link to copy by hand when copying is blocked, and says it failed for a link it may not share", async () => {
    result = "blocked";
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("members-link"));
    expect(hook.current.message).toBe(copy.share.blocked);
    expect(hook.current.fallbackUrl).toBe(`${origin}/batch/1978`);
    result = "refused";
    const mine = sheet({ kind: "mine" });
    await act(() => mine.result.current.choose("members-link"));
    expect(mine.result.current.message).toBe(copy.share.failed);
  });
});

describe("sending a photograph itself", () => {
  it("reads the screen-size file as soon as the sheet opens, then sends it with the line and the Join link", async () => {
    const { result: hook } = sheet({ kind: "photo", photoId, updatedAt });
    expect(loadPhoto).toHaveBeenCalledWith({ photoId, updatedAt });
    await act(() => hook.current.choose("send-photo"));
    expect(loadPhoto).toHaveBeenCalledTimes(1);
    expect(native.sharePhoto).toHaveBeenCalledWith({ file, text: copy.share.photoText, joinUrl: `${origin}/` });
    expect(native.share).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(hook.current.message).toBeNull();
  });

  it("says the photograph was saved where it could not be shared, and that it failed when it could not be read", async () => {
    photoResult = "saved";
    const saved = sheet({ kind: "photo", photoId, updatedAt });
    await act(() => saved.result.current.choose("send-photo"));
    expect(saved.result.current.message).toBe(copy.share.photoSaved);
    loadPhoto.mockResolvedValue(null);
    const unread = sheet({ kind: "photo", photoId, updatedAt });
    await act(() => unread.result.current.choose("send-photo"));
    expect(unread.result.current.message).toBe(copy.share.photoFailed);
    photoResult = "refused";
    loadPhoto.mockResolvedValue(file);
    const refused = sheet({ kind: "photo", photoId, updatedAt });
    await act(() => refused.result.current.choose("send-photo"));
    expect(refused.result.current.message).toBe(copy.share.photoFailed);
  });

  it("does not read a file for any other context", () => {
    sheet({ kind: "batch", year: 1978 });
    sheet({ kind: "archive" });
    expect(loadPhoto).not.toHaveBeenCalled();
  });
});

describe("a batch's family link", () => {
  it("is busy while the link is made for that batch, then shares it with the family link's own words", async () => {
    let answer: (value: ShareLinkAnswer) => void = () => undefined;
    request.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = hook.current.choose("family-link");
    });
    expect(hook.current.options.find((option) => option.id === "family-link")?.label).toBe(copy.share.familyCopying);
    expect(hook.current.options.every((option) => option.disabled)).toBe(true);
    await act(async () => {
      answer({ url: family });
      await done;
    });
    expect(request).toHaveBeenCalledWith(1978);
    expect(native.share).toHaveBeenCalledWith({ title: copy.brand, url: family });
    expect(hook.current.message).toBe(copy.share.familyCopied(SHARE_LINK_HOURS));
  });

  it("shows the link to copy by hand when copying is blocked, and the server's sentence when it refuses", async () => {
    result = "blocked";
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("family-link"));
    expect(hook.current.message).toBe(copy.share.familyReady);
    expect(hook.current.fallbackUrl).toBe(family);
    request.mockResolvedValueOnce({ error: copy.share.familyLimit });
    const second = sheet({ kind: "batch", year: 1978 });
    await act(() => second.result.current.choose("family-link"));
    expect(second.result.current.message).toBe(copy.share.familyLimit);
    expect(second.result.current.fallbackUrl).toBeNull();
  });

  it("makes one link each time the sheet is opened, and a fresh one when it is opened again", async () => {
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("family-link"));
    await act(() => hook.current.choose("family-link"));
    expect(request).toHaveBeenCalledTimes(1);
    act(() => hook.current.sheet.close());
    await waitFor(() => expect(hook.current.sheet.open).toBe(false));
    expect(hook.current.message).toBeNull();
    act(() => hook.current.sheet.show());
    await act(() => hook.current.choose("family-link"));
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("WhatsApp and options a context does not offer", () => {
  it("opens WhatsApp with the batch's invitation", async () => {
    const { result: hook } = sheet({ kind: "batch", year: 1978 });
    await act(() => hook.current.choose("whatsapp-batch"));
    const [url, target, features] = open.mock.calls[0] as [string, string, string];
    expect(new URL(url).searchParams.get("text")).toBe(`${copy.share.invite(1978)}\n${origin}/batch/1978`);
    expect([target, features]).toEqual(["_blank", "noopener,noreferrer"]);
    expect(native.share).not.toHaveBeenCalled();
  });

  it("does nothing for an option the context does not offer", async () => {
    const { result: hook } = sheet({ kind: "photo", photoId, updatedAt });
    await act(() => hook.current.choose("whatsapp-batch"));
    await act(() => hook.current.choose("family-link"));
    const feed = sheet({ kind: "archive" });
    await act(() => feed.result.current.choose("send-photo"));
    expect(open).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(native.share).not.toHaveBeenCalled();
    expect(native.sharePhoto).not.toHaveBeenCalled();
  });
});
