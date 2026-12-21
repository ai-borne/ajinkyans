import { AsyncLocalStorage } from "node:async_hooks";

// Server-Timing: names and durations only, never an id, a key or a value from a request. A browser's network panel (and
// the audit's measuring scripts) read it, so a slow step shows up as its own entry instead of one long wait.

const MAX_ENTRIES = 24;
const NAME_PATTERN = /[^A-Za-z0-9_-]/g;
const DESCRIPTION_PATTERN = /[^A-Za-z0-9 _.-]/g;

type Entry = { name: string; description: string; duration: number; calls: number };

export type TimingLog = {
  record: (name: string, durationMs: number, description?: string) => void;
  header: () => string;
};

function milliseconds(value: number): string {
  return String(Number(value.toFixed(1)));
}

function entryText(entry: Entry): string {
  const parts = [entry.description, entry.calls > 1 ? `${entry.calls} calls` : ""].filter(Boolean);
  const text = parts.length === 2 ? `${parts[0]} x${entry.calls}` : (parts[0] ?? "");
  return `${entry.name};dur=${milliseconds(entry.duration)}${text ? `;desc="${text}"` : ""}`;
}

export function createTimingLog(): TimingLog {
  const entries = new Map<string, Entry>();
  return {
    record(name, durationMs, description = "") {
      if (!Number.isFinite(durationMs) || durationMs < 0) return;
      const cleanName = name.replace(NAME_PATTERN, "");
      if (!cleanName) return;
      const cleanDescription = description.replace(DESCRIPTION_PATTERN, "").trim();
      const key = `${cleanName}|${cleanDescription}`;
      const existing = entries.get(key);
      if (existing) {
        existing.duration += durationMs;
        existing.calls += 1;
        return;
      }
      if (entries.size >= MAX_ENTRIES) return;
      entries.set(key, { name: cleanName, description: cleanDescription, duration: durationMs, calls: 1 });
    },
    header() {
      return [...entries.values()].map(entryText).join(", ");
    },
  };
}

const storage = new AsyncLocalStorage<TimingLog>();

export function runWithTimingLog<T>(log: TimingLog, run: () => T): T {
  return storage.run(log, run);
}

const now = () => performance.now();

// Runs one step and records how long it took under the current request's log. With no request being timed (a script, a
// test) it only runs the step. The time is recorded when the step throws, too.
export async function timed<T>(name: string, description: string, step: () => Promise<T>, clock: () => number = now): Promise<T> {
  const log = storage.getStore();
  if (!log) return step();
  const started = clock();
  try {
    return await step();
  } finally {
    log.record(name, clock() - started, description);
  }
}

const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;
const OTHER = "supabase-other";

// A database call's name comes from its kind and its table or function, which are fixed by the code, never from the
// ids and values that follow them. Anything it does not recognise gets one fixed word.
export function supabaseMetricName(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return OTHER;
  }
  if (path === "/auth/v1/user") return "auth-user";
  if (path === "/auth/v1/token") return "auth-token";
  if (path === "/auth/v1/.well-known/jwks.json") return "auth-jwks";
  if (path.startsWith("/auth/v1/admin/")) return "auth-admin";
  const rpc = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(path)?.[1];
  if (rpc) return IDENTIFIER.test(rpc) ? `rpc-${rpc}` : OTHER;
  const table = /^\/rest\/v1\/([^/]+)$/.exec(path)?.[1];
  if (table) return IDENTIFIER.test(table) ? `db-${table}` : OTHER;
  return OTHER;
}

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

// Passed as `global.fetch` to every Supabase client, so each call to the database shows up as its own entry.
export const timedSupabaseFetch: typeof fetch = (input, init) =>
  timed(supabaseMetricName(requestUrl(input)), "", () => fetch(input, init));

type Handler<Args extends unknown[]> = (request: Request, ...args: Args) => Promise<Response>;

// Adds a Server-Timing header: the whole request first, then every timed step. The header is built when the response
// is ready, so work that streams afterwards is not in it. A header the response already had is kept in front.
export function withServerTiming<Args extends unknown[]>(handler: Handler<Args>, options: { off?: boolean } = {}): Handler<Args> {
  if (options.off) return handler;
  return async (request, ...args) => {
    const log = createTimingLog();
    const started = now();
    const response = await runWithTimingLog(log, () => handler(request, ...args));
    const total = `total;dur=${milliseconds(now() - started)}`;
    const steps = log.header();
    const headers = new Headers(response.headers);
    const existing = headers.get("server-timing");
    headers.set("server-timing", [existing, total, steps].filter(Boolean).join(", "));
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
