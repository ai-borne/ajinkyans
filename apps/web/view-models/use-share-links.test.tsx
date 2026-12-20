import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copy } from "@/content/copy";
import { listShareLinks, revokeShareLinkRequest, type OwnShareLinkRow } from "@/lib/share-link-request";
import { linkEndsInWords } from "@/lib/share-expiry";
import { withProviders } from "@/screen-test/fake-supabase";
import { useShareLinks } from "./use-share-links";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/share-link-request", async () => ({
  ...(await vi.importActual<typeof import("@/lib/share-link-request")>("@/lib/share-link-request")),
  listShareLinks: vi.fn(),
  revokeShareLinkRequest: vi.fn(),
}));

const first: OwnShareLinkRow = { id: "00000000-0000-4000-8000-0000000010a1", kind: "batch", batchYear: 1998, createdAt: "2026-12-20T10:00:00Z", expiresAt: "2026-12-23T10:00:00Z" };
const second: OwnShareLinkRow = { ...first, id: "00000000-0000-4000-8000-0000000010a2", batchYear: 2004, expiresAt: "2026-12-22T08:30:00Z" };

function ready() {
  const { Providers, queries } = withProviders(null);
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  return { invalidate, ...renderHook(() => useShareLinks(), { wrapper: Providers }) };
}

beforeEach(() => {
  vi.mocked(listShareLinks).mockResolvedValue([first, second]);
  vi.mocked(revokeShareLinkRequest).mockResolvedValue(true);
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
});

describe("useShareLinks", () => {
  it("lists the member's own live links, each named by its batch and when it ends, from the content file", async () => {
    const { result } = ready();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.links).toEqual([
      { id: first.id, name: copy.shared.linkName(1998), ends: linkEndsInWords(first.expiresAt) },
      { id: second.id, name: copy.shared.linkName(2004), ends: linkEndsInWords(second.expiresAt) },
    ]);
  });

  it("names a link made before Phase 11 that is not for a batch plainly", async () => {
    vi.mocked(listShareLinks).mockResolvedValue([{ ...first, kind: "archive", batchYear: null }]);
    const { result } = ready();
    await waitFor(() => expect(result.current.links).toHaveLength(1));
    expect(result.current.links[0]?.name).toBe(copy.shared.linkNameOther);
  });

  it("says the list could not be read", async () => {
    vi.mocked(listShareLinks).mockRejectedValue(new Error(copy.shared.loadFailed));
    const { result } = ready();
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.links).toEqual([]);
  });

  it("revokes by id, says so, and reads the list again", async () => {
    const { result, invalidate } = ready();
    await waitFor(() => expect(result.current.links).toHaveLength(2));
    await act(() => result.current.revoke(first.id));
    expect(revokeShareLinkRequest).toHaveBeenCalledWith(first.id);
    expect(toast.success).toHaveBeenCalledWith(copy.shared.revoked);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["share-links"] });
    expect(result.current.busyId).toBeNull();
  });

  it("says when revoking failed, and revokes one link at a time", async () => {
    vi.mocked(revokeShareLinkRequest).mockResolvedValue(false);
    const { result } = ready();
    await waitFor(() => expect(result.current.links).toHaveLength(2));
    await act(() => Promise.all([result.current.revoke(first.id), result.current.revoke(second.id)]));
    expect(revokeShareLinkRequest).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(copy.shared.revokeFailed);
  });
});
