import { MAX_SHRINK_SOURCE_BYTES, MAX_UPLOAD_BYTES } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { megabytes } from "@/lib/megabytes";
import { isHeicUpload, isShrinkable } from "@/lib/shrink-plan";

export type Shrinker = (file: Blob, maxBytes: number) => Promise<Blob>;

// Decides what each chosen photograph needs before it is sent: nothing, a HEIC conversion, or a shrink.
// The server still checks size, real file type, and re-encodes every photograph, so this is a convenience only.
export async function prepareUpload(file: File, shrink: Shrinker): Promise<Blob> {
  if (file.size === 0) throw new Error(copy.upload.choose);
  const heic = isHeicUpload(file);
  const oversize = file.size > MAX_UPLOAD_BYTES;
  if (!heic && !oversize) return file;
  const limit = isShrinkable(file) ? MAX_SHRINK_SOURCE_BYTES : MAX_UPLOAD_BYTES;
  if (file.size > limit) throw new Error(copy.upload.tooLarge(megabytes(limit)));
  const failure = heic ? copy.upload.heic : copy.upload.shrinkFailed;
  let prepared: Blob;
  try {
    prepared = await shrink(file, MAX_UPLOAD_BYTES);
  } catch {
    throw new Error(failure);
  }
  if (prepared.size === 0 || prepared.size > MAX_UPLOAD_BYTES) throw new Error(copy.upload.shrinkFailed);
  return prepared;
}
