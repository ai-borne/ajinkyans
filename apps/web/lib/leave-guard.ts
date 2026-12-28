import { webLeaveGuard } from "./leave-guard-web";

/** Where the member was going when they were stopped: an address in the app, or null for one step back. */
export type WayOut = string | null;

/**
 * Stops a member who is about to leave a screen with something unsaved on it, so the screen can ask first. What to ask, and what
 * happens then, is view-models/use-unsaved-changes.ts. The website's version is in lib/leave-guard-web.ts. An Android or iPhone app
 * runs the same screens, where the phone's Back button is the same step back.
 */
export type LeaveGuard = {
  /** Called at the first change, and again each time the member decides to stay: the next step back stops here. */
  arm: () => void;
  /** Watches the screen for as long as it is open. Gives back the way to stop. */
  watch: (screen: { unsaved: () => boolean; stopped: (to: WayOut) => void }) => () => void;
  /** Nobody is stopped on this page any more: the member's session has ended, and nothing of theirs may stay on the screen. */
  letGo: () => void;
};

export const leaveGuard: LeaveGuard = webLeaveGuard();
