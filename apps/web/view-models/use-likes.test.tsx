import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_PAGE_SIZE, type CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { useLikes } from "./use-likes";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
const photos = (count: number) => Array.from({ length: count }, (_, n) => ({ id: idOf(n + 1) }));
const first = idOf(1);

type Write = { error: unknown } | "throws";

// A stand-in for supabase-js: the summary call answers 5 likes (none by the member) for every id it is asked about,
// and each like or unlike waits until the test settles it, so the screen can be checked in between.
function fakeClient() {
  const writes: unknown[][] = [];
  const pending: Array<(answer: Write) => void> = [];
  const rpc = vi.fn(async (_name: string, args: { p_photo_ids: string[] }) => ({
    data: args.p_photo_ids.map((id) => ({ photo_id: id, like_count: 5, liked_by_me: false })),
    error: null,
  }));
  function from(table: string) {
    const builder: Record<string, unknown> = {};
    for (const method of ["upsert", "delete", "eq"]) {
      builder[method] = (...args: unknown[]) => {
        writes.push([table, method, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      new Promise<Write>((settle) => pending.push(settle)).then((answer) =>
        answer === "throws" ? reject(new Error("network")) : resolve({ data: null, error: answer.error }),
      );
    return builder;
  }
  // A write is only waiting once the hook has awaited it, a moment after the tap. So: let that happen, answer the oldest
  // write, then let every step after it finish before the test looks again.
  const tick = () => new Promise((done) => setTimeout(done, 0));
  const settle = (answer: Write) =>
    act(async () => {
      await tick();
      pending.shift()?.(answer);
      await tick();
    });
  return { client: { rpc, from } as unknown as CoreClient, rpc, writes, settle };
}

function wrapper(client: CoreClient | null) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  };
}

async function ready(count = 3) {
  const database = fakeClient();
  const list = photos(count);
  const hook = renderHook(({ shown }) => useLikes(shown), { wrapper: wrapper(database.client), initialProps: { shown: list } });
  await waitFor(() => expect(hook.result.current.viewOf(first).count).toBe(5));
  return { database, list, ...hook };
}

beforeEach(() => vi.mocked(toast.error).mockClear());

describe("useLikes", () => {
  it("reads the counts with one summary call per page of photographs, and not again for the same page", async () => {
    const { database, list, rerender } = await ready(PHOTO_PAGE_SIZE + 6);
    await waitFor(() => expect(database.rpc).toHaveBeenCalledTimes(2));
    const asked = database.rpc.mock.calls.map(([name, args]) => [name, args.p_photo_ids]);
    expect(asked).toEqual([
      ["photo_like_summary", list.slice(0, PHOTO_PAGE_SIZE).map((photo) => photo.id)],
      ["photo_like_summary", list.slice(PHOTO_PAGE_SIZE).map((photo) => photo.id)],
    ]);
    rerender({ shown: [...list] });
    expect(database.rpc).toHaveBeenCalledTimes(2);
  });

  it("knows nothing, and asks nothing, without a session", () => {
    const { result } = renderHook(() => useLikes(photos(2)), { wrapper: wrapper(null) });
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: null });
  });

  it("likes at once on screen, sending only the photograph's id, and keeps it when the server agrees", async () => {
    const { database, result } = await ready();
    act(() => void result.current.toggle(first));
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 6 });
    expect(database.writes).toEqual([
      ["photo_likes", "upsert", { photo_id: first }, { onConflict: "photo_id,profile_id", ignoreDuplicates: true }],
    ]);
    await database.settle({ error: null });
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 6 });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("puts the count back and shows the content file's message when the server refuses a like", async () => {
    for (const refusal of [{ error: { message: "denied" } }, "throws"] as const) {
      const { database, result, unmount } = await ready();
      act(() => void result.current.toggle(first));
      expect(result.current.viewOf(first).count).toBe(6);
      await database.settle(refusal);
      expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
      expect(toast.error).toHaveBeenLastCalledWith(copy.likes.failed);
      unmount();
    }
  });

  it("unlikes a liked photograph by its id only, at once on screen", async () => {
    const { database, result } = await ready();
    act(() => void result.current.toggle(first));
    await database.settle({ error: null });
    act(() => void result.current.toggle(first));
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
    expect(database.writes.at(-2)).toEqual(["photo_likes", "delete"]);
    expect(database.writes.at(-1)).toEqual(["photo_likes", "eq", "photo_id", first]);
    await database.settle({ error: null });
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
  });

  it("sends one request at a time: taps while one is on its way send nothing more", async () => {
    const { database, result } = await ready();
    act(() => {
      void result.current.toggle(first);
      void result.current.toggle(first);
      void result.current.toggle(first);
    });
    const sent = () => database.writes.filter(([, method]) => method === "upsert" || method === "delete").map(([, method]) => method);
    expect(sent()).toEqual(["upsert"]);
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 6 });
    await database.settle({ error: null });
    act(() => void result.current.toggle(first));
    expect(sent()).toEqual(["upsert", "delete"]);
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
  });

  it("likes on a double tap but never unlikes, and does nothing on a held photograph", async () => {
    const { database, result } = await ready();
    act(() => result.current.likeByGesture({ id: idOf(2), held: true }));
    expect(database.writes).toEqual([]);
    act(() => result.current.likeByGesture({ id: first }));
    await database.settle({ error: null });
    act(() => result.current.likeByGesture({ id: first }));
    expect(database.writes.filter(([, method]) => method === "delete")).toEqual([]);
    expect(database.writes.filter(([, method]) => method === "upsert")).toHaveLength(1);
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 6 });
  });
});
