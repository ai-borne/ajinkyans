import { diagnostics } from "../content/diagnostics.ts";

export type ModerationStep = keyof typeof diagnostics.steps;
export type LogSink = (line: string) => void;
export type ModerationReport = (step: ModerationStep, error?: unknown) => void;

const TYPE_NAME = /^[A-Za-z][A-Za-z0-9_.]{0,63}$/;
// Order matters: whole web addresses go first so their keys and tokens go with them.
const SENSITIVE: RegExp[] = [
  /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi,
  /[^\s@]+@[^\s@]+\.[^\s@]+/g,
  /\b(?:authorization|token|secret|password|api[-_ ]?key|key)\b\s*[:=]\s*(?:bearer\s+)?\S+/gi,
  /\bbearer\s+\S+/gi,
  /[A-Za-z0-9+/=_.-]{24,}/g,
  /\d{7,}/g,
];

function clean(text: string): string {
  const scrubbed = SENSITIVE.reduce((value, pattern) => value.replace(pattern, diagnostics.redacted), text);
  const oneLine = scrubbed.replace(/\s+/g, " ").trim();
  return oneLine.slice(0, diagnostics.maxReasonLength) || diagnostics.noReason;
}

export function describeFailure(error: unknown): { errorType: string; reason: string } {
  if (error instanceof Error) {
    const errorType = TYPE_NAME.test(error.name) ? error.name : diagnostics.unknownType;
    return { errorType, reason: clean(String(error.message)) };
  }
  if (typeof error === "string") return { errorType: diagnostics.notAnError, reason: clean(error) };
  return { errorType: diagnostics.notAnError, reason: diagnostics.noReason };
}

// Writes one line saying which step failed and why. It never receives the photo,
// user details or settings, and it never throws, so it cannot change the decision.
export function reportModerationFailure(
  step: ModerationStep,
  error?: unknown,
  sink: LogSink = (line) => console.error(line),
): void {
  try {
    const line = JSON.stringify({ event: diagnostics.event, step, ...describeFailure(error) });
    sink(line);
  } catch {
    // A broken log must never change the safety decision.
  }
}
