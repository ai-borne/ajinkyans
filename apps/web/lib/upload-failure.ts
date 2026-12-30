import { copy } from "@/content/copy";
import type { DiagnosticReport } from "./diagnostics";

/**
 * What can be done about an upload that did not work:
 * - tryAgain: nothing is wrong with the photograph. It is sent again by itself (lib/upload-recovery.ts), then by a button.
 * - wait: sent again now it would be refused the same way. The limit has to pass, or the member has to correct the details.
 * - signIn: the session has ended.
 * - check: the member has added a great many, and has to show that a person is there. What is left waits for that, and then goes on.
 * - cannotWork: this photograph can never be added as it is, so it gets an explanation and never a Retry.
 */
export type FailureKind = "tryAgain" | "wait" | "signIn" | "check" | "cannotWork";

/** Said beside a refusal's words by the upload route, where the status alone does not tell what would help. */
export const REFUSAL = { botCheck: "bot-check", details: "details", leaving: "leaving" } as const;
export type Refusal = (typeof REFUSAL)[keyof typeof REFUSAL];

/** Its message is for the member to read. The status it was answered with, or what was thrown, is for a report. */
export class UploadFailure extends Error {
  readonly kind: FailureKind;
  readonly status?: number;
  constructor(kind: FailureKind, message: string, { status, cause }: { status?: number; cause?: unknown } = {}) {
    super(message, { cause });
    this.kind = kind;
    this.status = status;
  }
}

/** What to tell the makers of the app when a photograph was given up on. */
export const uploadReport = ({ status, cause }: UploadFailure): DiagnosticReport =>
  status ? { area: "upload", step: "answer", status } : { area: "upload", step: "attempt", error: cause };

const REQUEST_TIMEOUT = 408;

function sort(status: number, reply: { error?: string; reason?: string } | null): FailureKind {
  if (status === 401) return "signIn";
  if (reply?.reason === REFUSAL.botCheck) return "check";
  if (status === 429 || reply?.reason === REFUSAL.details || reply?.reason === REFUSAL.leaving) return "wait";
  if (status === REQUEST_TIMEOUT) return "tryAgain";
  // The app gives a reason in words whenever it refuses a photograph. Without one, something on the way answered in its place.
  return status >= 400 && status < 500 && reply?.error ? "cannotWork" : "tryAgain";
}

/** For an answer that did not add the photograph, one that cannot be read included. */
export function refusedUpload(status: number, reply: { error?: string; reason?: string } | null): UploadFailure {
  const kind = sort(status, reply);
  return new UploadFailure(kind, kind === "signIn" ? copy.upload.signedOut : (reply?.error ?? copy.upload.failed), { status });
}

/** Anything thrown that nobody sorted is taken for a dropped line. Its own words are not the member's to read. */
export const asUploadFailure = (error: unknown): UploadFailure =>
  error instanceof UploadFailure ? error : new UploadFailure("tryAgain", copy.upload.failed, { cause: error });
