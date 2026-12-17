import { shrinkAttempts, type ShrinkAttempt } from "@/lib/shrink-plan";

// Tries each size and quality in turn, one at a time (a phone has little memory), and returns the first copy that fits.
export async function shrinkToLimit(options: {
  width: number;
  height: number;
  maxBytes: number;
  encode: (attempt: ShrinkAttempt) => Promise<Blob | null>;
}): Promise<Blob | null> {
  for (const attempt of shrinkAttempts(options.width, options.height)) {
    try {
      const blob = await options.encode(attempt);
      if (blob && blob.size > 0 && blob.size <= options.maxBytes) return blob;
    } catch {
      // A phone can run out of memory at a large size. Fall through to the next, smaller attempt.
    }
  }
  return null;
}
