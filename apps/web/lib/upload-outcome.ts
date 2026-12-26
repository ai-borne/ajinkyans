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

export function uploadOutcome(results: readonly UploadResult[]): UploadOutcome {
  const clear = results.filter((result) => result.moderation === "clear");
  const held = results.length - clear.length;
  const sentences: string[] = [];
  if (clear.length > 0) sentences.push(archiveSentence(clear.length));
  if (held > 0) sentences.push(heldSentence(held));
  const shareCount = clear.length;
  if (results.length === 0) return { sentences, path: null, shareCount };
  // The member can open their own photograph at once, held or not, so a single one opens its own page.
  const only = results.length === 1 ? results[0] : undefined;
  if (only?.id) return { sentences, path: `/photo/${only.id}`, shareCount };
  return { sentences, path: "/archive", shareCount };
}

export type FinishedUpload = {
  sentences: string[];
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
