import {
  MAX_UPLOAD_BYTES,
  createUploadFieldsSchema,
  detectImageKind,
  hasArchiveAccess,
  looksLikeSvg,
  readVouchingEnabled,
  type UploadFields,
} from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

export type UploadDecision =
  | { ok: true; fields: UploadFields }
  | { ok: false; status: 400 | 403; error: string };

export function assessUpload(input: {
  profileStatus: string | null;
  size: number;
  bytes: Uint8Array;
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
  if (input.size > MAX_UPLOAD_BYTES || input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 400, error: apiErrors.tooLarge };
  }
  if (looksLikeSvg(input.bytes) || !detectImageKind(input.bytes)) {
    return { ok: false, status: 400, error: apiErrors.badImage };
  }
  const parsed = createUploadFieldsSchema(input.now).safeParse(input.fields);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? apiErrors.checkDetails };
  }
  return { ok: true, fields: parsed.data };
}
