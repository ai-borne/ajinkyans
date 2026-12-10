import { copy } from "@/content/copy";

export type BatchGate =
  | { mode: "open"; story: string; signIn: string }
  | { mode: "closed"; sentence: (year: number) => string; signIn: string };

export function batchGateCopy(vouchingEnabled: boolean): BatchGate {
  if (vouchingEnabled) return { mode: "closed", sentence: copy.batch.closed, signIn: copy.batch.signIn };
  return { mode: "open", story: copy.batch.open, signIn: copy.batch.signIn };
}
