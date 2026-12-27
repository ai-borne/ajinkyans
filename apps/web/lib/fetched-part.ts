import { deviceTimers, type Timers } from "./timers";

/** How long to wait before a part of the app that is fetched when it is first needed is asked for again. */
export const PART_RETRY_MS = [1_000, 4_000] as const;

export type PartWorld = {
  /** Goes on at once if there is a line, and when it is back if there is not. */
  ready: () => Promise<void>;
  timers?: Timers;
};

/** Does what needs a fetched part of the app, again after each wait while that part did not arrive. Anything else thrown is passed on at once. */
export async function untilArrived<T>(
  attempt: () => Promise<T>,
  { ready, timers = deviceTimers(), didNotArrive = () => true }: PartWorld & { didNotArrive?: (error: unknown) => boolean },
): Promise<T> {
  for (const ms of PART_RETRY_MS) {
    try {
      return await attempt();
    } catch (error) {
      if (!didNotArrive(error)) throw error;
      await ready();
      await new Promise<void>((resolve) => timers.after(ms, resolve));
    }
  }
  return attempt();
}
