import type { CoreClient } from "./queries";

// Test support, shared by the unit tests of the small database modules (likes, reports, blocks): a stand-in for
// supabase-js that records every call, in order, and answers with what it is given.
export type FakeAnswer = { data?: unknown; error?: unknown } | "throws";

const builderMethods = ["select", "insert", "upsert", "update", "delete", "eq", "in", "is", "gt", "order", "single"] as const;

export function fakeCoreClient(answer: FakeAnswer) {
  const asked: unknown[][] = [];
  const settle = () => {
    if (answer === "throws") return Promise.reject(new Error("network"));
    return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
  };
  const builder: Record<string, unknown> = {};
  for (const method of builderMethods) {
    builder[method] = (...args: unknown[]) => {
      asked.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => settle().then(resolve, reject);
  const client = {
    rpc: (name: string, args: unknown) => {
      asked.push(["rpc", name, args]);
      return settle();
    },
    from: (table: string) => {
      asked.push(["from", table]);
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, asked };
}

// The ways a call can fail that every module turns into the same typed failure.
export const plainFailures: FakeAnswer[] = [{ error: { message: "denied" } }, { data: [], error: { message: "denied" } }, "throws"];
