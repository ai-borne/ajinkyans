import { UPLOAD_CONCURRENCY } from "./upload-queue";

export type TurnstileWidget = {
  execute: () => void;
  reset: () => void;
};

// One widget per upload in flight, plus one that is already solving the next photograph's check.
export const TOKEN_POOL_SIZE = UPLOAD_CONCURRENCY + 1;

const CHECK_TIMEOUT_MS = 20_000;
// Cloudflare accepts a token for five minutes. Stop trusting one after four so it never expires on the way.
const TOKEN_FRESH_MS = 4 * 60 * 1000;

type Slot = {
  widget: TurnstileWidget | null;
  state: "idle" | "running" | "ready";
  used: boolean;
  token: string;
  at: number;
  timer: ReturnType<typeof setTimeout> | null;
};

type Waiter = { resolve: (token: string) => void; reject: (error: Error) => void };

// Every photograph still gets its own Turnstile token, and the server still verifies each one.
// The pool only solves several checks at the same time, and ahead of the uploads, so none waits in line.
// A token goes to exactly one photograph, and a stale or unused one is dropped, never reused.
export function createTokenPool(options: {
  failed: string;
  size?: number;
  timeoutMs?: number;
  freshMs?: number;
  now?: () => number;
}) {
  const size = options.size ?? TOKEN_POOL_SIZE;
  const timeoutMs = options.timeoutMs ?? CHECK_TIMEOUT_MS;
  const freshMs = options.freshMs ?? TOKEN_FRESH_MS;
  const now = options.now ?? Date.now;
  const slots: Slot[] = Array.from({ length: size }, () => ({
    widget: null,
    state: "idle",
    used: false,
    token: "",
    at: 0,
    timer: null,
  }));
  const waiters: Waiter[] = [];
  // Photographs in this attempt that have not been given a token yet.
  let wanted = 0;

  const inFlight = () => slots.filter((slot) => slot.state !== "idle").length;

  function release(slot: Slot) {
    if (slot.timer) clearTimeout(slot.timer);
    slot.timer = null;
    slot.state = "idle";
    slot.token = "";
  }

  function settled() {
    wanted = Math.max(0, wanted - 1);
  }

  function start(slot: Slot) {
    const widget = slot.widget;
    if (!widget) return;
    if (slot.used) widget.reset();
    slot.used = true;
    slot.state = "running";
    slot.timer = setTimeout(() => fail(slot), timeoutMs);
    widget.execute();
  }

  // Starts idle widgets until enough checks are running or ready. A failed check never prefetches, so it cannot loop.
  function fill(prefetch: boolean) {
    const target = Math.min(size, prefetch ? Math.max(wanted, waiters.length) : waiters.length);
    let supply = inFlight();
    for (const slot of slots) {
      if (supply >= target) return;
      if (slot.state === "idle" && slot.widget) {
        start(slot);
        supply += 1;
      }
    }
  }

  function serve() {
    while (waiters.length > 0) {
      const ready = slots
        .filter((slot) => slot.state === "ready")
        .sort((left, right) => left.at - right.at)[0];
      if (!ready) return;
      const token = ready.token;
      const fresh = now() - ready.at <= freshMs;
      release(ready);
      if (!fresh) continue;
      waiters.shift()?.resolve(token);
      settled();
    }
  }

  function failOldest() {
    if (waiters.length <= inFlight()) return;
    waiters.shift()?.reject(new Error(options.failed));
    settled();
  }

  function fail(slot: Slot) {
    release(slot);
    failOldest();
    fill(false);
  }

  function onToken(index: number, value: string) {
    const slot = slots[index];
    if (!slot) return;
    if (slot.state === "ready" && !value) {
      release(slot);
      return;
    }
    if (slot.state !== "running") return;
    if (!value) {
      fail(slot);
      return;
    }
    if (slot.timer) clearTimeout(slot.timer);
    slot.timer = null;
    slot.state = "ready";
    slot.token = value;
    slot.at = now();
    serve();
    if (slot.state === "ready" && wanted === 0) release(slot);
    fill(true);
  }

  function onReady(index: number, widget: TurnstileWidget) {
    const slot = slots[index];
    if (!slot) return;
    release(slot);
    slot.widget = widget;
    slot.used = false;
    fill(true);
  }

  function nextToken(): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      waiters.push({ resolve, reject });
      serve();
      fill(true);
    });
  }

  // Start solving checks for this many photographs right away, so they run while the images are prepared.
  function begin(count: number) {
    wanted = Math.max(0, count);
    fill(true);
  }

  function end() {
    wanted = 0;
    for (const slot of slots) release(slot);
    for (const waiter of waiters.splice(0)) waiter.reject(new Error(options.failed));
  }

  return { onToken, onReady, nextToken, begin, end };
}

export type TokenPool = ReturnType<typeof createTokenPool>;

export type TokenSlot = {
  onToken: (token: string) => void;
  onReady: (widget: TurnstileWidget) => void;
  appearance: "interaction-only" | undefined;
};

// One entry per widget the form renders. The first keeps its normal look. The extra ones stay out of sight.
export function tokenSlots(pool: TokenPool, count: number = TOKEN_POOL_SIZE): TokenSlot[] {
  return Array.from({ length: count }, (_, index) => ({
    onToken: (token: string) => pool.onToken(index, token),
    onReady: (widget: TurnstileWidget) => pool.onReady(index, widget),
    appearance: index === 0 ? undefined : "interaction-only",
  }));
}
