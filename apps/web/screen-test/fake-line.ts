import type { Connection, DeviceConnection } from "@/lib/connection";
import type { Timers } from "@/lib/timers";

// A made-up phone's connection and clock, for tests of what waits, goes on and tries again. Both pass the contracts the real ones do.

const GOOD_LINE: Connection = { offline: false, savesData: false, slow: false };

export function fakeLine() {
  let now = GOOD_LINE;
  const watchers = new Set<{ changed: () => void }>();
  const connection: DeviceConnection = {
    now: () => now,
    watch: (changed) => {
      const watcher = { changed };
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
  };
  const become = (offline: boolean) => {
    now = { ...now, offline };
    for (const { changed } of [...watchers]) changed();
  };
  return {
    connection,
    goOffline: () => become(true),
    comeBack: () => become(false),
    slowDown: () => void (now = { ...now, slow: true }),
    watching: () => watchers.size,
  };
}

/** Lets everything that is ready to go on do so. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function fakeClock() {
  let now = 0;
  const set = new Set<{ at: number; run: () => void }>();
  const timers: Timers = {
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      set.add(timer);
      return () => void set.delete(timer);
    },
  };
  return {
    timers,
    /** How long each timer still has to run, soonest first. */
    left: () => [...set].map(({ at }) => at - now).sort((a, b) => a - b),
    /** Moves the time on, stopping at each timer on the way so that what it sets going happens then. */
    pass: async (ms: number) => {
      const end = now + ms;
      await settle();
      for (;;) {
        const next = [...set].filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        set.delete(next);
        next.run();
        await settle();
      }
      now = end;
    },
  };
}
