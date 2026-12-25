import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { requestAccountDeletion } from "@/lib/account-delete-request";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { fakeSupabase, held, withProviders, type FakeAnswer } from "@/screen-test/fake-supabase";
import { useDeleteAccount } from "./use-delete-account";

vi.mock("@/lib/account-delete-request", async () => ({
  ...(await vi.importActual<typeof import("@/lib/account-delete-request")>("@/lib/account-delete-request")),
  requestAccountDeletion: vi.fn(),
}));

let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));

const words = copy.settings.deleteAccount;
const preview = (over: Record<string, unknown> = {}) => ({ data: [{ photographs: 3, likes: 12, links: 1, last_admin: false, ...over }] });

function ready(answer: FakeAnswer | (() => FakeAnswer | Promise<FakeAnswer>) = preview()) {
  const fake = fakeSupabase({}, { account_deletion_preview: answer });
  const { Providers } = withProviders(fake.client);
  const leave = vi.fn();
  const hook = renderHook(() => useDeleteAccount({ schoolNumber: "1204", leave }), { wrapper: Providers });
  return { ...hook, asked: fake.asked, leave };
}

async function openWithToken(result: ReturnType<typeof ready>["result"]) {
  const reset = vi.fn();
  act(() => result.current.sheet.show());
  await waitFor(() => expect(result.current.preview.lines).toHaveLength(3));
  act(() => {
    result.current.onReady({ execute: vi.fn(), reset });
    result.current.onToken("human-token");
  });
  return reset;
}

beforeEach(() => {
  photos = fakeDevicePhotos();
  vi.mocked(requestAccountDeletion).mockReset();
  vi.mocked(requestAccountDeletion).mockResolvedValue({ ok: true });
});

describe("useDeleteAccount", () => {
  it("reads the preview only once the sheet opens, and lists what will go with the photographs first", async () => {
    const { result, asked } = ready();
    expect(asked).toEqual([]);
    act(() => result.current.sheet.show());
    await waitFor(() => expect(result.current.preview.loading).toBe(false));
    expect(asked).toEqual([["rpc", "account_deletion_preview", undefined]]);
    expect(result.current.preview.lines).toEqual([words.photographs(3), words.likes(12), words.links(1)]);
    expect(result.current.preview.lastAdmin).toBe(false);
  });

  it("can delete only once the typed number is the member's own and Turnstile has passed", async () => {
    const { result } = ready();
    act(() => result.current.sheet.show());
    await waitFor(() => expect(result.current.preview.lines).toHaveLength(3));
    expect(result.current.canDelete).toBe(false);
    act(() => result.current.setTyped("1205"));
    act(() => result.current.onToken("human-token"));
    expect(result.current.matches).toBe(false);
    expect(result.current.canDelete).toBe(false);
    act(() => result.current.setTyped(" 1204 "));
    expect(result.current.matches).toBe(true);
    expect(result.current.canDelete).toBe(true);
    act(() => result.current.onToken(""));
    expect(result.current.canDelete).toBe(false);
  });

  it("never lets the last admin delete, and says why", async () => {
    const { result } = ready(preview({ last_admin: true }));
    act(() => result.current.sheet.show());
    await waitFor(() => expect(result.current.preview.lastAdmin).toBe(true));
    act(() => {
      result.current.setTyped("1204");
      result.current.onToken("human-token");
    });
    expect(result.current.canDelete).toBe(false);
  });

  it("says the counts could not be read, and cannot delete without them", async () => {
    const { result } = ready("throws");
    act(() => result.current.sheet.show());
    await waitFor(() => expect(result.current.preview.failed).toBe(true));
    act(() => {
      result.current.setTyped("1204");
      result.current.onToken("human-token");
    });
    expect(result.current.canDelete).toBe(false);
  });

  it("sends the typed number and the token, then leaves the app once the server says it is done", async () => {
    const { result, leave } = ready();
    await openWithToken(result);
    act(() => result.current.setTyped(" 1204 "));
    await act(() => result.current.remove());
    expect(requestAccountDeletion).toHaveBeenCalledWith(
      { schoolNumber: "1204", turnstileToken: "human-token" },
      { onProgress: expect.any(Function) },
    );
    expect(leave).toHaveBeenCalledTimes(1);
    expect(photos.clearOnSignOut).toHaveBeenCalledTimes(1);
    expect(photos.clearOnSignOut.mock.invocationCallOrder[0]).toBeLessThan(leave.mock.invocationCallOrder[0]!);
  });

  it("shows the server's sentence when it refuses, and asks Turnstile again for a fresh token", async () => {
    vi.mocked(requestAccountDeletion).mockResolvedValue({ error: words.lastAdmin });
    const { result, leave } = ready();
    const reset = await openWithToken(result);
    act(() => result.current.setTyped("1204"));
    await act(() => result.current.remove());
    expect(result.current.message).toBe(words.lastAdmin);
    expect(result.current.canDelete).toBe(false);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
  });

  it("sends one request at a time, and is busy while it is on its way", async () => {
    const pending = held<{ ok: true }>();
    vi.mocked(requestAccountDeletion).mockReturnValue(pending.promise);
    const { result } = ready();
    await openWithToken(result);
    act(() => result.current.setTyped("1204"));
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.remove();
      void result.current.remove();
    });
    expect(result.current.busy).toBe(true);
    expect(result.current.canDelete).toBe(false);
    await act(async () => {
      pending.release({ ok: true });
      await first;
    });
    expect(requestAccountDeletion).toHaveBeenCalledTimes(1);
  });

  it("says how many photographs are left while the server deletes them round by round, and nothing before or after", async () => {
    const pending = held<{ error: string }>();
    vi.mocked(requestAccountDeletion).mockImplementation(async (_input, options) => {
      options?.onProgress?.(7);
      return pending.promise;
    });
    const { result } = ready();
    await openWithToken(result);
    act(() => result.current.setTyped("1204"));
    expect(result.current.progress).toBeNull();
    let sent: Promise<void> = Promise.resolve();
    act(() => {
      sent = result.current.remove();
    });
    await waitFor(() => expect(result.current.progress).toBe(words.deletingLeft(7)));
    await act(async () => {
      pending.release({ error: words.stopped });
      await sent;
    });
    expect(result.current.progress).toBeNull();
    expect(result.current.message).toBe(words.stopped);
  });

  it("starts afresh each time the sheet opens", async () => {
    vi.mocked(requestAccountDeletion).mockResolvedValue({ error: words.failed });
    const { result } = ready();
    await openWithToken(result);
    act(() => result.current.setTyped("1204"));
    await act(() => result.current.remove());
    expect(result.current.message).toBe(words.failed);
    act(() => result.current.sheet.close());
    await waitFor(() => expect(result.current.sheet.open).toBe(false));
    act(() => result.current.sheet.show());
    expect(result.current.typed).toBe("");
    expect(result.current.message).toBeNull();
  });
});
