import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTICE_KINDS } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { SHOWN_NOTICE_KINDS } from "@/lib/notice-kinds";
import { fakeDevicePhotos } from "@/screen-test/fake-device-photos";
import { useNotices } from "./use-notices";

const refresh = vi.hoisted(() => vi.fn());
let photos = fakeDevicePhotos();
vi.mock("@/lib/device-photos", () => ({ devicePhotos: () => photos }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
beforeEach(() => {
  refresh.mockClear();
  photos = fakeDevicePhotos();
});

const user = "11111111-1111-4111-8111-111111111111";
const liker = "22222222-2222-4222-8222-222222222222";
const kept = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e01";
const removed = "7d3f5a52-0c2e-4f6e-9a55-1b6a2f0c9e02";
const notice = (id: string, kind: string, photo_id: string | null = kept, over: Record<string, unknown> = {}) => ({
  id,
  kind,
  user_id: user,
  photo_id,
  actor_id: kind === NOTICE_KINDS.like ? liker : null,
  school_number: kind === NOTICE_KINDS.tag ? "1204" : null,
  read_at: null,
  actor_username: kind === NOTICE_KINDS.like ? "Meera" : null,
  photo_openable: photo_id === removed ? false : photo_id ? true : null,
  ...over,
});

// Answers the bell's one call with the notices it was given, and keeps every call made. A marked-read write goes through
// the table. Reading a table is a test failure: the notices, names and links come from one call.
function fakeClient(rows: unknown[]) {
  const asked: unknown[][] = [];
  const reads = { notices: 0 };
  const client = {
    rpc: (name: string, args: unknown) => {
      asked.push(["rpc", name, args]);
      if (name === "notices_page") reads.notices += 1;
      return Promise.resolve({ data: rows, error: null });
    },
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const method of ["update", "eq"]) {
        builder[method] = (...args: unknown[]) => {
          asked.push([method, ...args]);
          return builder;
        };
      }
      builder.select = () => {
        throw new Error("the bell reads no table");
      };
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null });
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, asked, reads };
}

function wrapper(client: CoreClient) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}

describe("useNotices", () => {
  it("asks the database, in one call, only for the notice kinds the app can word", async () => {
    const database = fakeClient([notice("n1", NOTICE_KINDS.tag)]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(database.asked).toEqual([["rpc", "notices_page", { p_kinds: SHOWN_NOTICE_KINDS, p_limit: 50 }]]);
    expect(result.current.rows.map((row) => row.id)).toEqual(["n1"]);
  });

  it("never hands the screen an unknown kind, even if the database sends one", async () => {
    const database = fakeClient([notice("n1", NOTICE_KINDS.like), notice("n2", NOTICE_KINDS.tag), notice("n3", "photo_comment")]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rows.map((row) => row.id)).toEqual(["n1", "n2"]);
  });

  it("names the liker on a like notice, and links only the photographs the member can still open, with no second call", async () => {
    const database = fakeClient([notice("n1", NOTICE_KINDS.like), notice("n2", NOTICE_KINDS.like, removed)]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rows[0]?.actorName).toBe("Meera");
    expect(result.current.rows.map((row) => row.href)).toEqual([`/photo/${kept}`, null]);
    expect(database.asked).toHaveLength(1);
  });

  it("marks one notice read by its id, then reads the list again", async () => {
    const database = fakeClient([notice("n2", NOTICE_KINDS.tag)]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = database.reads.notices;
    await act(() => result.current.markRead("n2"));
    expect(database.asked).toContainEqual(["update", { read_at: expect.any(String) }]);
    expect(database.asked).toContainEqual(["eq", "id", "n2"]);
    expect(database.reads.notices).toBe(before + 1);
    // The tabs are kept for a while with the header they came with, which would bring back a count that is no longer true.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("wipes the phone's copy of a photograph that a notice says cannot be opened any more, once, and no other", async () => {
    const { client } = fakeClient([notice("n1", NOTICE_KINDS.like), notice("n2", NOTICE_KINDS.like, removed), notice("n3", NOTICE_KINDS.tag, removed), notice("n4", NOTICE_KINDS.like, null)]);
    const { result, rerender } = renderHook(() => useNotices(user), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.rows).toHaveLength(4));
    rerender();
    expect(photos.forget.mock.calls).toEqual([[removed]]);
  });
});
