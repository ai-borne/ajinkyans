import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { copy } from "@/content/copy";
import { photoCard } from "@/screen-test/photo-card";
import { postOf } from "@/screen-test/photo-post";
import { useLikes } from "./use-likes";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const idOf = (n: number) => `7d3f5a52-0c2e-4f6e-9a55-${String(n).padStart(12, "0")}`;
// Every card arrives with its likes, from the same call that listed it: 5 likes, none by the member.
const photos = (count: number) => Array.from({ length: count }, (_, n) => ({ id: idOf(n + 1), like_count: 5, liked_by_me: false }));
const first = idOf(1);

type Write = { error: unknown } | "throws";

// A stand-in for supabase-js where each like or unlike waits until the test settles it, so the screen can be checked in
// between. Any function call fails the test: the likes arrive with the cards, so nothing is asked.
function fakeClient() {
  const writes: unknown[][] = [];
  const pending: Array<(answer: Write) => void> = [];
  const rpc = vi.fn(async () => {
    throw new Error("likes ask the database for no summary");
  });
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

const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function wrapper(client: CoreClient | null) {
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
  queries.clear();
  const hook = renderHook(({ shown }) => useLikes(shown), { wrapper: wrapper(database.client), initialProps: { shown: list } });
  expect(hook.result.current.viewOf(first).count).toBe(5);
  return { database, list, ...hook };
}

beforeEach(() => vi.mocked(toast.error).mockClear());

describe("useLikes", () => {
  it("shows the likes each card came with, and asks the database for nothing", async () => {
    const { database, list, result } = await ready(30 + 6);
    for (const photo of list) expect(result.current.viewOf(photo.id)).toEqual({ liked: false, count: 5 });
    expect(database.rpc).not.toHaveBeenCalled();
    expect(database.writes).toEqual([]);
  });

  it("shows a card's own yes: liked by the member, with its count", async () => {
    const database = fakeClient();
    const { result } = renderHook(() => useLikes([{ id: first, like_count: 2, liked_by_me: true }]), { wrapper: wrapper(database.client) });
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 2 });
  });

  it("knows no count for a card that carries no like facts, and for one it was never given", async () => {
    const { result } = renderHook(() => useLikes([{ id: first }, { id: idOf(2), like_count: null, liked_by_me: null }]), { wrapper: wrapper(null) });
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: null });
    expect(result.current.viewOf(idOf(2))).toEqual({ liked: false, count: null });
    expect(result.current.viewOf(idOf(9))).toEqual({ liked: false, count: null });
  });

  it("sends nothing without a session, though it still shows what the card came with", () => {
    const { result } = renderHook(() => useLikes(photos(2)), { wrapper: wrapper(null) });
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
    act(() => void result.current.toggle(first));
    expect(result.current.viewOf(first)).toEqual({ liked: false, count: 5 });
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

  it("writes the like the server agreed to into the pages already held, so coming back to the Feed or Me shows it", async () => {
    const { database, list, result } = await ready();
    // Both in one post, as after an upload of two.
    const posts = [postOf(list.map((photo) => photoCard(photo.id, photo)))];
    queries.setQueryData(["photos", null, null, null, null, null, null, null, null, null], posts);
    queries.setQueryData(["my-photos", "owner", null, null], posts);
    queries.setQueryData(["profile", "someone"], { id: "kept as it is" });
    act(() => void result.current.toggle(first));
    await database.settle({ error: null });
    for (const key of [["photos", null, null, null, null, null, null, null, null, null], ["my-photos", "owner", null, null]]) {
      const [post] = queries.getQueryData<typeof posts>(key)!;
      expect(post!.photos[0]).toEqual({ ...posts[0]!.photos[0], like_count: 6, liked_by_me: true });
      expect(post!.photos[1]).toBe(posts[0]!.photos[1]);
    }
    expect(queries.getQueryData(["profile", "someone"])).toEqual({ id: "kept as it is" });
  });

  it("does not write a refused like into the pages", async () => {
    const { database, list, result } = await ready();
    const posts = [postOf(list.map((photo) => photoCard(photo.id, photo)))];
    queries.setQueryData(["photos", null], posts);
    act(() => void result.current.toggle(first));
    await database.settle({ error: { message: "denied" } });
    expect(queries.getQueryData<typeof posts>(["photos", null])?.[0]).toEqual(posts[0]);
  });

  it("shows a newer count from a fresh list over the one it remembered, and the remembered one while the list is the same", async () => {
    const { database, list, result, rerender } = await ready();
    act(() => void result.current.toggle(first));
    await database.settle({ error: null });
    rerender({ shown: list.map((photo) => ({ ...photo })) });
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 6 });
    rerender({ shown: list.map((photo, n) => (n === 0 ? { ...photo, like_count: 9, liked_by_me: true } : photo)) });
    expect(result.current.viewOf(first)).toEqual({ liked: true, count: 9 });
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
