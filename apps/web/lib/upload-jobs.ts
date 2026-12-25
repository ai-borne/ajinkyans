import type { UploadDetails } from "./upload-form-data";
import { uploadKeyFor } from "./upload-key";
import { createUploadPlan, type PostFields } from "./upload-plan";
import type { UnsentPhoto } from "./upload-store";

/** What one photograph is sent as. All its tries are the same, so the server saves it once and in the right post. */
export type UploadJob = { uploadKey: string; details: UploadDetails; post: PostFields };

const same = (one: UploadDetails | null, other: UploadDetails) => JSON.stringify(one) === JSON.stringify(other);

/**
 * The key, words and post of every photograph being sent. Those just chosen go in one post (lib/upload-plan.ts). Those kept on the
 * device since an earlier visit (lib/upload-store.ts) stay in their own, whatever it was, until the member changes the words.
 */
export function createUploadJobs(makeKey: () => string) {
  const plan = createUploadPlan(makeKey);
  const keys = new Map<string, string>();
  const kept = new Map<string, Pick<UploadJob, "details" | "post">>();
  let words: UploadDetails | null = null;

  function of(id: string): UploadJob {
    const uploadKey = uploadKeyFor(keys, id, makeKey);
    const own = kept.get(id);
    if (own) return { uploadKey, ...own };
    if (!words) throw new Error("A photograph is sent only after its attempt began");
    return { uploadKey, details: words, post: plan.fieldsFor(id) };
  }

  return {
    restore({ id, details, post }: Pick<UnsentPhoto, "id" | "details" | "post">) {
      keys.set(id, id);
      kept.set(id, { details, post });
      words ??= details;
    },
    /** At the start of each attempt: what is about to be sent, and the words in the form, or null when nobody pressed a button. */
    begin(details: UploadDetails | null, ids: readonly string[]) {
      if (!details) return;
      if (!same(words, details)) kept.clear();
      words = details;
      plan.begin(details, ids.filter((id) => !kept.has(id)));
    },
    of,
    /** Whether it was sent before, or kept since an earlier visit. */
    knows: (id: string) => keys.has(id),
    /** What the form says when it is opened again during an upload. */
    words: () => words,
    /** The pass-out year they are all of, for the link the member shares, or nothing. */
    batchYear(ids: readonly string[]): string {
      const years = new Set(ids.map((id) => of(id).details.batchYear));
      return years.size === 1 ? [...years][0]! : "";
    },
    forget(id: string) {
      keys.delete(id);
      kept.delete(id);
    },
    clear() {
      plan.clear();
      keys.clear();
      kept.clear();
      words = null;
    },
  };
}

export type UploadJobs = ReturnType<typeof createUploadJobs>;
