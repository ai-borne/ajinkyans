import type { DiagnosticReport } from "./diagnostics";

// Why the app's own decoder did not open a HEIC, and the code it is reported under. Never the decoder's own words: they can quote the file.
const CODES = {
  /** The decoder did not arrive. Nothing is wrong with the photograph. */
  notLoaded: "heic_not_loaded",
  /** It broke down over the photograph, or the device had too little memory for it. */
  crashed: "heic_crashed",
  timedOut: "heic_timed_out",
  /** The file is broken, or of a kind the decoder does not know. */
  unreadable: "heic_unreadable",
  /** More pixels than a phone has memory for. That is no fault of the app, so it is not reported. */
  tooLarge: null,
} as const;
export type HeicFailureReason = keyof typeof CODES;

export class HeicFailure extends Error {
  readonly reason: HeicFailureReason;
  constructor(reason: HeicFailureReason) {
    super(reason);
    this.reason = reason;
  }
}

export const didNotLoad = (error: unknown): boolean => error instanceof HeicFailure && error.reason === "notLoaded";

/** What to tell the makers of the app, or nothing. */
export function heicReport({ reason }: HeicFailure): DiagnosticReport | null {
  const code = CODES[reason];
  return code && { area: "upload", step: "heic", code };
}
