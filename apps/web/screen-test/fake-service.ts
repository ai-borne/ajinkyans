// Test support for the server routes: a stand-in for a supabase-js client (the member's own, or the server's service
// client) that records every query it is asked, step by step, and answers each with what the test decides. Nothing
// here talks to a database.
export type FakeQuery = { table?: string; rpc?: string; args?: unknown; steps: unknown[][] };
export type FakeReply = { data?: unknown; error?: unknown } | "throws";

const steps = ["select", "insert", "update", "delete", "eq", "is", "gt", "gte", "lt", "in", "order", "limit", "single", "maybeSingle"];

export function fakeService(reply: (query: FakeQuery) => FakeReply) {
  const queries: FakeQuery[] = [];
  const settle = (query: FakeQuery) => {
    const answer = reply(query);
    if (answer === "throws") return Promise.reject(new Error("network"));
    return Promise.resolve({ data: answer.data ?? null, error: answer.error ?? null });
  };
  const builder = (query: FakeQuery) => {
    const chain: Record<string, unknown> = {};
    for (const step of steps) {
      chain[step] = (...args: unknown[]) => {
        query.steps.push([step, ...args]);
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => settle(query).then(resolve, reject);
    return chain;
  };
  const client = {
    from(table: string) {
      const query: FakeQuery = { table, steps: [] };
      queries.push(query);
      return builder(query);
    },
    rpc(name: string, args?: unknown) {
      const query: FakeQuery = { rpc: name, args, steps: [] };
      queries.push(query);
      return settle(query);
    },
  };
  return { client: client as never, queries, tables: () => queries.map((query) => query.table ?? `rpc:${query.rpc}`) };
}

// A member's own client that answers the two questions every member route asks: their profile, and whether vouching is on.
export function fakeMember(profile: { status: string; role: string } | null, vouching = true) {
  return fakeService((query) => {
    if (query.rpc === "vouching_enabled") return { data: vouching };
    if (query.table === "profiles") return { data: profile };
    return { data: null };
  });
}
