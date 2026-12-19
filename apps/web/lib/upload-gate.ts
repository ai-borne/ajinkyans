import {
  DB_ERROR_CODES,
  MAX_UPLOAD_BYTES,
  UPLOAD_BURST_LIMIT,
  createUploadFieldsSchema,
  detectImageKind,
  hasArchiveAccess,
  looksLikeSvg,
  readVouchingEnabled,
  type ImageKind,
  type UploadFields,
} from "@ajinkyans/core";
import { apiErrors } from "@/content/api";

export type UploadDecision =
  | { ok: true; fields: UploadFields }
  | { ok: false; status: 400 | 403 | 429; error: string };

const DECLARED_KINDS: Record<string, ImageKind | "svg"> = {
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/pjpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/svg": "svg",
};

function declaredKind(contentType: string | null | undefined): ImageKind | "svg" | null {
  if (!contentType) return null;
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!type || type === "application/octet-stream") return null;
  return DECLARED_KINDS[type] ?? null;
}

export function assessUpload(input: {
  profileStatus: string | null;
  size: number;
  bytes: Uint8Array;
  contentType?: string | null;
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
  if (input.size > MAX_UPLOAD_BYTES || input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 400, error: apiErrors.tooLarge };
  }
  const kind = detectImageKind(input.bytes);
  const declared = declaredKind(input.contentType);
  if (looksLikeSvg(input.bytes) || kind == null || declared === "svg" || (declared != null && declared !== kind)) {
    return { ok: false, status: 400, error: apiErrors.badImage };
  }
  if ((input.recentUploads ?? 0) >= UPLOAD_BURST_LIMIT) {
    return { ok: false, status: 429, error: apiErrors.burst };
  }
  const parsed = createUploadFieldsSchema(input.now).safeParse(input.fields);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? apiErrors.checkDetails };
  }
  return { ok: true, fields: parsed.data };
}

export function savedUploadError(code: string | undefined, detail?: string): { status: 400 | 429; error: string } {
  if (code === DB_ERROR_CODES.tooMany || detail?.includes("upload burst limit reached")) {
    return { status: 429, error: apiErrors.burst };
  }
  return { status: 400, error: apiErrors.saveFailed };
}
