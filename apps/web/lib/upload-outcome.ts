import { copy } from "@/content/copy";
import { shareLink } from "./whatsapp-share";

export type UploadDecision = "clear" | "quarantined";

export type UploadResult = {
  id?: string;
  moderation: UploadDecision;
  /** The photograph is saved and its school numbers are not. */
  tagsNotSaved?: true;
};

export type UploadOutcome = {
  sentences: string[];
  path: string | null;
  /** Photographs a batchmate can already see. Held ones are not counted. */
  shareCount: number;
};

function archiveSentence(count: number) {
  if (count === 1) return copy.upload.addedArchive;
  return copy.upload.addedManyArchive(count);
}

function heldSentence(count: number) {
  if (count === 1) return copy.upload.addedHeld;
  return copy.upload.addedManyHeld(count);
}

/** How many the batch can see already, and how many wait for an admin. */
function counted(results: readonly UploadResult[]): { clear: number; held: number } {
  const clear = results.filter((result) => result.moderation === "clear").length;
  return { clear, held: results.length - clear };
}

export function uploadOutcome(results: readonly UploadResult[]): UploadOutcome {
  const { clear, held } = counted(results);
  const sentences: string[] = [];
  if (clear > 0) sentences.push(archiveSentence(clear));
  if (held > 0) sentences.push(heldSentence(held));
  const shareCount = clear;
  if (results.length === 0) return { sentences, path: null, shareCount };
  // The member can open their own photograph at once, held or not, so a single one opens its own page.
  const only = results.length === 1 ? results[0] : undefined;
  if (only?.id) return { sentences, path: `/photo/${only.id}`, shareCount };
  return { sentences, path: "/archive", shareCount };
}

/** The same in the few words of the message that comes when the sheet is closed. `leftOut` is how many could not be added. */
export function uploadNews(results: readonly UploadResult[], leftOut = 0): string[] {
  const { clear, held } = counted(results);
  const more: string[] = [];
  if (held > 0 && clear > 0) more.push(copy.upload.news.heldToo(held));
  else if (held > 0) more.push(held === 1 ? copy.upload.news.held : copy.upload.news.heldMany(held));
  if (leftOut > 0) more.push(copy.upload.leftOut(leftOut));
  if (clear === 0) return more;
  const added = clear === 1 ? copy.upload.added : copy.upload.addedMany(clear);
  return more.length > 0 ? [`${added}.`, ...more] : [added];
}

export type FinishedUpload = {
  sentences: string[];
  /** The short words for the same, for a member who does not have the sheet open. */
  news: string[];
  /** The page that shows what was added, or null when nothing was added. */
  path: string | null;
  /** The "Tell your batch" link. Null unless at least one photograph passed the photo check. */
  shareLink: string | null;
};

// What the page shows when the last photograph is saved. The share link counts clear photographs only,
// so a photograph held for review is never announced to the batch. `leftOut` is how many could not be added.
export function finishedUpload(
  results: readonly UploadResult[],
  share: { rawBatchYear: string | null | undefined; origin: string },
  leftOut = 0,
): FinishedUpload {
  const outcome = uploadOutcome(results);
  return {
    sentences: leftOut > 0 ? [...outcome.sentences, copy.upload.leftOut(leftOut)] : outcome.sentences,
    news: uploadNews(results, leftOut),
    path: outcome.path,
    shareLink: shareLink({ count: outcome.shareCount, rawBatchYear: share.rawBatchYear, origin: share.origin }),
  };
}

export type UploadReply = { error?: string; reason?: string; id?: string; moderation?: string; tagsNotSaved?: true };

// The upload route's answer, as far as it can be trusted: only text fields and a plain yes are kept, and anything else is dropped.
export function readUploadReply(payload: unknown): UploadReply | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const reply: UploadReply = {};
  if (typeof record.error === "string") reply.error = record.error;
  if (typeof record.reason === "string") reply.reason = record.reason;
  if (typeof record.id === "string") reply.id = record.id;
  if (typeof record.moderation === "string") reply.moderation = record.moderation;
  if (record.tagsNotSaved === true) reply.tagsNotSaved = true;
  return reply;
}

export function acceptedUploadDecision(payload: UploadReply | null): (UploadResult & { id: string }) | null {
  if (!payload || typeof payload.id !== "string" || payload.id.length === 0) return null;
  return { id: payload.id, moderation: payload.moderation === "clear" ? "clear" : "quarantined", ...(payload.tagsNotSaved && { tagsNotSaved: true }) };
}
