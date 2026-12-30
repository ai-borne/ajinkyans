import { DB_ERROR_CODES, hasArchiveAccess, readVouchingEnabled, usernameSchema } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { uploadEntryHref } from "./upload-entry";

export function profileCreateFields(input: {
  suggestedName: string | null;
  nameTaken: boolean;
}): { showUsername: boolean; username: string } {
  const parsed = usernameSchema.safeParse(input.suggestedName ?? "");
  if (parsed.success && !input.nameTaken) return { showUsername: false, username: parsed.data };
  const username = parsed.success ? parsed.data : (input.suggestedName ?? "").trim();
  return { showUsername: true, username };
}

export function afterCreatePath(input: { canEnterArchive: boolean; passoutYear: number }): string {
  if (!input.canEnterArchive) return "/enter";
  return uploadEntryHref(input.passoutYear);
}

/** A missing vouching flag stays on. Founder promotion is the only other way a new profile can enter. */
export function archiveAccessAfterCreate(input: { vouchingEnabled?: boolean; founderPromoted: boolean }): boolean {
  if (input.founderPromoted) return true;
  return hasArchiveAccess("pending", readVouchingEnabled(input.vouchingEnabled));
}

/** What to tell the member, and whether it is their name that has to be another one: the box for it is shown then. */
export function profileWriteError(error: {
  code?: string;
  message?: string;
}): { message: string; nameTaken: boolean } {
  const text = error.message ?? "";
  if (error.code === DB_ERROR_CODES.duplicate && /school_number/i.test(text)) {
    return { message: copy.profile.numberTaken, nameTaken: false };
  }
  if (error.code === DB_ERROR_CODES.duplicate && /username/i.test(text)) {
    return { message: copy.profile.nameTaken, nameTaken: true };
  }
  if (error.code === DB_ERROR_CODES.nameReserved) return { message: copy.profile.nameReserved, nameTaken: true };
  return { message: copy.profile.check, nameTaken: false };
}
