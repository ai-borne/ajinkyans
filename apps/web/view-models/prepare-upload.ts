import { MAX_SHRINK_SOURCE_BYTES, PHOTO_IMAGE_VARIANTS, isHeicFile, isPhotoFile, type MadeCopies, type PhotoCopies } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import type { Diagnostics } from "@/lib/diagnostics";
import { untilArrived, type PartWorld } from "@/lib/fetched-part";
import { HeicFailure, didNotLoad, heicReport } from "@/lib/heic-failure";
import { megabytes } from "@/lib/megabytes";
import type { PhotoResizer } from "@/lib/photo-resizer";
import { UploadFailure } from "@/lib/upload-failure";

// What is sent for one photograph: its three copies and the day it was taken. The original file stays on the device.
export type PreparedUpload = { copies: PhotoCopies<Blob>; captureDay: string | null };

export type PrepareTools = PartWorld & {
  resize: PhotoResizer;
  captureDay: (file: Blob) => Promise<string | null>;
  report: Diagnostics["report"];
};

export function sentBytes(photo: Pick<PreparedUpload, "copies">): number {
  return PHOTO_IMAGE_VARIANTS.reduce((total, variant) => total + photo.copies[variant].size, 0);
}

// This device would fail the same way each time, so none of these is ever offered a Retry.
const cannotWork = (why: string) => new UploadFailure("cannotWork", why);

// Why a photograph was not opened. Only the app's own decoder failing is news to the makers of the app.
function notOpened(error: unknown, file: File, report: PrepareTools["report"]): UploadFailure {
  // The send has ended meanwhile.
  if (error instanceof UploadFailure) return error;
  if (!(error instanceof HeicFailure)) return cannotWork(isHeicFile(file) ? copy.upload.heic : copy.upload.unreadable);
  const fault = heicReport(error);
  if (fault) report(fault);
  if (didNotLoad(error)) return new UploadFailure("tryAgain", copy.upload.heicNotOpened);
  return cannotWork(error.reason === "tooLarge" ? copy.upload.shrinkFailed : copy.upload.heic);
}

// Makes a chosen photograph ready to send, or says in plain words why it cannot be. The server checks every copy again.
export async function prepareUpload(file: File, tools: PrepareTools): Promise<PreparedUpload> {
  if (file.size === 0) throw cannotWork(copy.upload.choose);
  if (!isPhotoFile(file)) throw cannotWork(copy.upload.unreadable);
  if (file.size > MAX_SHRINK_SOURCE_BYTES) throw cannotWork(copy.upload.tooLarge(megabytes(MAX_SHRINK_SOURCE_BYTES)));
  let made: MadeCopies<Blob> | null;
  try {
    made = await untilArrived(() => tools.resize(file), { ready: tools.ready, timers: tools.timers, didNotArrive: didNotLoad });
  } catch (error) {
    throw notOpened(error, file, tools.report);
  }
  if (!made) throw cannotWork(copy.upload.shrinkFailed);
  return { copies: made.copies, captureDay: await tools.captureDay(file) };
}
