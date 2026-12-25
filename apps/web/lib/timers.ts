import { webTimers } from "./timers-web";

/**
 * The device's timers. The website's version is in lib/timers-web.ts. An app may need its own behind the same shape, because a phone
 * stops a page's timers while the app is in the background. Every version has to pass screen-test/timers-contract.ts.
 */
export type Timers = {
  /** Runs something once, after this many milliseconds. Gives back the way to call it off. */
  after: (ms: number, run: () => void) => () => void;
};

/** The timers of the device this runs on. The one line an app changes. */
export const deviceTimers = (): Timers => webTimers;
