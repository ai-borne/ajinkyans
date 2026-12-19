import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { NOTICE_KINDS } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";
import { SHOWN_NOTICE_KINDS } from "@/lib/notice-kinds";
import { useNotices } from "./use-notices";

const user = "11111111-1111-4111-8111-111111111111";
const notice = (id: string, kind: string) => ({ id, kind, user_id: user, photo_id: "p1", school_number: "1204", read_at: null });

// Answers every read with the rows it was given, and keeps each call made on the notifications table.
function fakeClient(rows: unknown[]) {
  const asked: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit", "update"]) {
    builder[method] = (...args: unknown[]) => {
      asked.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null });
  return { client: { from: () => builder } as unknown as CoreClient, asked };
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
  it("asks the database only for the notice kinds the app can word", async () => {
    const database = fakeClient([notice("n1", NOTICE_KINDS.tag)]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(database.asked).toContainEqual(["in", "kind", SHOWN_NOTICE_KINDS]);
    expect(result.current.rows.map((row) => row.id)).toEqual(["n1"]);
  });

  it("never hands the screen a like notice or an unknown kind, even if the database sends one", async () => {
    const database = fakeClient([
      notice("n1", NOTICE_KINDS.like),
      notice("n2", NOTICE_KINDS.tag),
      notice("n3", "photo_report"),
    ]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rows.map((row) => row.id)).toEqual(["n2"]);
  });

  it("marks one notice read by its id, then reads the list again", async () => {
    const database = fakeClient([notice("n2", NOTICE_KINDS.tag)]);
    const { result } = renderHook(() => useNotices(user), { wrapper: wrapper(database.client) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const reads = database.asked.filter((call) => call[0] === "select").length;
    await act(() => result.current.markRead("n2"));
    expect(database.asked).toContainEqual(["update", { read_at: expect.any(String) }]);
    expect(database.asked).toContainEqual(["eq", "id", "n2"]);
    expect(database.asked.filter((call) => call[0] === "select").length).toBe(reads + 1);
  });
});
