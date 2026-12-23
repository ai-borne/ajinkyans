import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

// A made-up phone: the browser storage the kept photographs live in, and the real public/sw.js running on it. The storage does
// what Chromium and WebKit were both seen to do: a deleted cache is not brought back by a late write to it, and (WebKit) a
// name written twice keeps its first place.

export const ORIGIN = "https://ajinkyans.test";
const script = readFileSync(join(import.meta.dirname, "../public/sw.js"), "utf8");

type Asked = string | { url: string };
const addressOf = (asked: Asked) => new URL(typeof asked === "string" ? asked : asked.url, ORIGIN).href;

export function fakeDevice() {
  const stores = new Map<string, Map<string, Response>>();
  const saved = new Map<string, string>();
  let full = false;
  const cacheOn = (kept: Map<string, Response>) => ({
    addAll: async (urls: string[]) => urls.forEach((url) => kept.set(addressOf(url), new Response(`cached:${url}`))),
    put: async (asked: Asked, response: Response) => {
      if (full) throw new DOMException("no room", "QuotaExceededError");
      kept.set(addressOf(asked), response);
    },
    match: async (asked: Asked) => kept.get(addressOf(asked))?.clone(),
    keys: async () => [...kept.keys()].map((url) => ({ url })),
    delete: async (asked: Asked) => kept.delete(addressOf(asked)),
  });
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return cacheOn(stores.get(name)!);
    },
    has: async (name: string) => stores.has(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (asked: Asked, { cacheName }: { cacheName?: string } = {}) => {
      for (const [name, kept] of stores) if ((cacheName ?? name) === name && kept.has(addressOf(asked))) return kept.get(addressOf(asked))!.clone();
      return undefined;
    },
  };
  // One at a time, in the order asked for.
  let last: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, ...rest: unknown[]) => {
      const turn = last.then(rest.at(-1) as () => unknown);
      last = turn.catch(() => undefined);
      return turn;
    },
  };
  const settings = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
  return {
    stores,
    caches: caches as unknown as CacheStorage,
    locks: locks as unknown as LockManager,
    settings: settings as unknown as Storage,
    fill: () => (full = true),
    /** The names of everything kept in the caches whose name starts so. */
    names: (prefix: string) => [...stores].flatMap(([name, kept]) => (name.startsWith(prefix) ? [...kept.keys()].map((url) => url.slice(ORIGIN.length)) : [])),
  };
}

export type FakeDevice = ReturnType<typeof fakeDevice>;

type Handler = (event: Record<string, unknown>) => void;
type Ask = { method?: string; origin?: string; mode?: string; destination?: string };
export type Network = (path: string) => Response | Promise<Response>;

/** Starts the real service worker on a made-up phone, in front of a made-up network. */
export function startWorker(device: FakeDevice = fakeDevice(), network: Network = (path) => new Response(`network:${path}`)) {
  const handlers = new Map<string, Handler>();
  const asked: { path: string; cache?: string }[] = [];
  const timers = new Set<() => void>();
  const clock = { now: Date.UTC(2026, 11, 23) };
  const took = { over: false, clients: false };
  const context = vm.createContext({
    URL,
    Response,
    Date: { now: () => clock.now },
    setTimeout: (run: () => void) => {
      timers.add(run);
      return run;
    },
    clearTimeout: (run: () => void) => timers.delete(run),
    navigator: { locks: device.locks },
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
      skipWaiting: async () => void (took.over = true),
      clients: { claim: async () => void (took.clients = true) },
    },
    caches: device.caches,
    fetch: async (request: { url: string }, init: { cache?: string } = {}) => {
      const { pathname, search } = new URL(request.url);
      asked.push({ path: pathname + search, ...init });
      return network(pathname + search);
    },
  });
  vm.runInContext(script, context);

  /** Hands the worker an event. `finished` is when everything it asked to be kept alive for is done. */
  function send(type: string, event: Record<string, unknown> = {}) {
    const alive: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers.get(type)?.({
      ...event,
      waitUntil: (work: Promise<unknown>) => void alive.push(work),
      respondWith: (response: Promise<Response>) => (answer = response),
    });
    const finished = async () => {
      await answer?.catch(() => undefined);
      for (let done = 0; done < alive.length; done += 1) await alive[done];
    };
    return { answer, finished };
  }
  const load = (path: string, { method = "GET", origin = ORIGIN, mode = "no-cors", destination = "image" }: Ask = {}) =>
    send("fetch", { request: { url: `${origin}${path}`, method, mode, destination, headers: new Headers() } });

  return {
    device,
    asked,
    clock,
    took,
    read: <T>(name: string): T => vm.runInContext(name, context) as T,
    run: (type: string, event?: Record<string, unknown>) => send(type, event).finished(),
    load,
    /** What the worker answers, once it has finished everything the answer set going. */
    see: async (path: string, ask?: Ask) => {
      const { answer, finished } = load(path, ask);
      const response = await answer;
      await finished();
      return response;
    },
    /** Lets every wait the worker is in run out. */
    timeUp: () => {
      const due = [...timers];
      timers.clear();
      for (const run of due) run();
    },
  };
}
