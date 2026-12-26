import {
  DB_ERROR_CODES,
  UPLOAD_BURST_LIMIT,
  checkPhotoCopies,
  createUploadFieldsSchema,
  hasArchiveAccess,
  readVouchingEnabled,
  type PhotoCopies,
  type UploadFields,
} from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { REFUSAL, type Refusal } from "./upload-failure";

export type UploadDecision =
  // The copies are the cleaned bytes, the only ones that may be stored. The size is the master's own.
  | { ok: true; fields: UploadFields; copies: PhotoCopies<Uint8Array>; width: number; height: number }
  | { ok: false; status: 400 | 403 | 429; error: string; reason?: Refusal };

// Everything that is checked about an upload once its files are read: may this member add photographs, are the three
// files what the page should have made, have they sent too many, and are the details allowed.
export function assessUpload(input: {
  profileStatus: string | null;
  copies: PhotoCopies<Uint8Array>;
  recentUploads?: number;
  fields: {
    captureYear: number | null;
    batchYear: number | null;
    house: string | null;
    occasion: string | null;
    occasionNote: string | null;
    schoolNumbers: string[];
  };
  vouchingEnabled?: boolean;
  now?: Date;
}): UploadDecision {
  if (!hasArchiveAccess(input.profileStatus, readVouchingEnabled(input.vouchingEnabled))) {
    return { ok: false, status: 403, error: apiErrors.vouchRequired };
  }
  const checked = checkPhotoCopies(input.copies);
  if (!checked.ok) {
    return { ok: false, status: 400, error: checked.reason === "bytes" ? apiErrors.tooLarge : apiErrors.badImage };
  }
  if ((input.recentUploads ?? 0) >= UPLOAD_BURST_LIMIT) {
    return { ok: false, status: 429, error: apiErrors.burst };
  }
  const parsed = createUploadFieldsSchema(input.now).safeParse(input.fields);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? apiErrors.checkDetails, reason: REFUSAL.details };
  }
  return { ok: true, fields: parsed.data, copies: checked.copies, width: checked.width, height: checked.height };
}

// Postgres' own classes for a row it will not have, now or later: bad data, a broken rule, no right to it, a refusal by a trigger.
// Any other code, or none, is the database's trouble and not the photograph's, so the phone may try again.
const REFUSED_FOR_GOOD = /^(22|23|42|P0)/;

/** What a member is told when the database refuses a photograph, or the post it was to go in. Never the database's own words. */
export function savedUploadError(code: string | undefined, detail?: string): { status: 400 | 429 | 503; error: string; reason?: Refusal } {
  if (code === DB_ERROR_CODES.uploadCheck) return { status: 429, error: apiErrors.uploadNeedsCheck, reason: REFUSAL.botCheck };
  if (code === DB_ERROR_CODES.tooMany || detail?.includes("burst limit reached")) {
    return { status: 429, error: apiErrors.burst };
  }
  if (code === DB_ERROR_CODES.postFull) return { status: 400, error: apiErrors.postFull };
  return { status: REFUSED_FOR_GOOD.test(code ?? "") ? 400 : 503, error: apiErrors.saveFailed };
}
