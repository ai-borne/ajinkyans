import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { CoreClient } from "@ajinkyans/core/client";
import { SupabaseContext } from "@/components/providers-context";

// Test support for hook and screen tests that talk to the database: a stand-in for supabase-js that records every
// call in order and answers each table or function with what the test hands it. An answer may be a function, called
// each time, so a test can hold a write open (to see the busy state) or change its answer between calls.
export type FakeAnswer = { data?: unknown; error?: unknown } | "throws";
type Answers = Record<string, FakeAnswer | (() => FakeAnswer | Promise<FakeAnswer>)>;

const builderMethods = ["select", "insert", "upsert", "update", "delete", "eq", "in", "is", "order"] as const;

async function settle(answer: Answers[string] | undefined) {
  const given = typeof answer === "function" ? await answer() : (answer ?? {});
  if (given === "throws") throw new Error("network");
  return { data: given.data ?? null, error: given.error ?? null };
}

export function fakeSupabase(tables: Answers = {}, functions: Answers = {}) {
  const asked: unknown[][] = [];
  function from(table: string) {
    asked.push([table]);
    const builder: Record<string, unknown> = {};
    for (const method of builderMethods) {
      builder[method] = (...args: unknown[]) => {
        asked.push([table, method, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => settle(tables[table]).then(resolve, reject);
    return builder;
  }
  const rpc = (name: string, args: unknown) => {
    asked.push(["rpc", name, args]);
    return settle(functions[name]);
  };
  const auth = { getSession: async () => ({ data: { session: { access_token: "member-token" } } }) };
  return { client: { from, rpc, auth } as unknown as CoreClient, asked };
}

// A promise the test settles by hand, to look at the screen while a call is on its way.
export function held<T>() {
  let release: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => (release = resolve));
  return { promise, release };
}

// The member layout's providers, with a fresh query cache for each test and the given database (or none).
export function withProviders(client: CoreClient | null) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queries}>
        <SupabaseContext.Provider value={client}>{children}</SupabaseContext.Provider>
      </QueryClientProvider>
    );
  }
  return { Providers, queries };
}
