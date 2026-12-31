// Signing out, for the website and a later Android or iPhone app: its two addresses, how long anybody waits, and what the server answers.

/** Signs out the browser that sends its form here, and leads to the home page. */
export const SIGN_OUT_PATH = "/auth/sign-out";
/** With a sign-in in the header, signs that member out. Without one, finishes what could not be finished before. */
export const FINISH_SIGN_OUT_PATH = "/api/v1/auth/sign-out";
/** Where a browser keeps what will finish a sign-out later, sealed by our server. Several of them have _1, _2 and so on behind the name. */
export const UNFINISHED_COOKIE = "aj_sign_out";
const SIGN_OUT_PATHS: readonly string[] = [SIGN_OUT_PATH, FINISH_SIGN_OUT_PATH];
export const isSignOutPath = (pathname: string): boolean => SIGN_OUT_PATHS.includes(pathname);

/**
 * The longest a member who has pressed Sign out waits, in milliseconds: for the device to clear what it keeps, then for the sign-in service
 * to answer our server. What takes longer is done afterwards, so the device is cleared within the two together. `answer` is how long the
 * page waits for our own server, which needs `service` of it, before it says that no answer came.
 */
export const SIGN_OUT_WAITS = { device: 2000, service: 4000, answer: 10_000 } as const;

/**
 * What became of the sign-outs that were still to be finished: every one is done, one is still to do, one can never be done because what was
 * kept for it could not be read any more, or there was none. Only the first says anything about the member's other devices.
 */
export const SIGN_OUT_OUTCOMES = ["finished", "unfinished", "lost", "none"] as const;
export type SignOutOutcome = (typeof SIGN_OUT_OUTCOMES)[number];

/** The server's answer at FINISH_SIGN_OUT_PATH. `finished`: there is nothing left to do, and nothing was given up. */
export const signOutAnswer = (outcome: SignOutOutcome) => ({ finished: outcome === "finished" || outcome === "none", outcome });
