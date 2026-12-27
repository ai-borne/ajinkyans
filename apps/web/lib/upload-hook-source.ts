import { readFileSync } from "node:fs";
import { join } from "node:path";

// The upload view-model lives in several files: the chosen photographs, those made ready before Post, the copies kept of them, the rare check, sending one, sending them
// all, and the hook that joins them.
// Boundary tests read them as one so they keep guarding the whole upload flow, wherever a line sits.
const UPLOAD_HOOK_FILES = [
  "view-models/use-upload-queue.ts",
  "view-models/early-copies.ts",
  "view-models/use-early-copies.ts",
  "view-models/upload-copies.ts",
  "view-models/use-upload-check.ts",
  "view-models/send-photo.ts",
  "view-models/use-unsent-photos.ts",
  "view-models/use-tags-notice.ts",
  "view-models/use-upload-submit.ts",
  "view-models/use-upload.ts",
] as const;

export function readUploadHook(root: string): string {
  return UPLOAD_HOOK_FILES.map((file) => readFileSync(join(root, file), "utf8")).join("\n");
}
