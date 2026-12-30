import { DB_ERROR_CODES } from "@ajinkyans/core";
import { refusedForGood } from "./database-refusal";
import { deviceDiagnostics } from "./diagnostics";

// What a member may simply type another one for.
const ORDINARY: readonly string[] = [DB_ERROR_CODES.duplicate, DB_ERROR_CODES.nameReserved];

/**
 * Tells the makers that the database would not have what a member's form sent, by its short code alone. The form checks the same rules
 * first, so this means that the two have drifted apart. A name or a number that is taken is an ordinary answer, and so are a name
 * that is kept for admins and a lost line.
 */
export function reportRefusedSave(area: "profile" | "report", code: string | undefined) {
  if (code && refusedForGood(code) && !ORDINARY.includes(code)) deviceDiagnostics().report({ area, step: "save", code });
}
