import { MAX_SHRINK_SOURCE_BYTES, PHOTO_IMAGE_VARIANTS, isHeicFile, isPhotoFile, type MadeCopies, type PhotoCopies } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { megabytes } from "@/lib/megabytes";
import type { PhotoResizer } from "@/lib/photo-resizer";

// What is sent for one photograph: its three copies and the day it was taken. The original file stays on the device.
export type PreparedUpload = { copies: PhotoCopies<Blob>; captureDay: string | null };

export type PrepareTools = { resize: PhotoResizer; captureDay: (file: Blob) => Promise<string | null> };

export function sentBytes(photo: PreparedUpload): number {
  return PHOTO_IMAGE_VARIANTS.reduce((total, variant) => total + photo.copies[variant].size, 0);
}

// Makes a chosen photograph ready to send, or says in plain words why it cannot be. The server checks every copy again.
export async function prepareUpload(file: File, tools: PrepareTools): Promise<PreparedUpload> {
  if (file.size === 0) throw new Error(copy.upload.choose);
  if (!isPhotoFile(file)) throw new Error(copy.upload.unreadable);
  if (file.size > MAX_SHRINK_SOURCE_BYTES) throw new Error(copy.upload.tooLarge(megabytes(MAX_SHRINK_SOURCE_BYTES)));
  let made: MadeCopies<Blob> | null;
  try {
    made = await tools.resize(file);
  } catch {
    throw new Error(isHeicFile(file) ? copy.upload.heic : copy.upload.unreadable);
  }
  if (!made) throw new Error(copy.upload.shrinkFailed);
  return { copies: made.copies, captureDay: await tools.captureDay(file) };
}
