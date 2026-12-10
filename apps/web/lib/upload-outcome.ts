import { copy } from "@/content/copy";

export type UploadDecision = "clear" | "quarantined";

export type UploadResult = {
  id?: string;
  moderation: UploadDecision;
};

export type UploadOutcome = {
  sentences: string[];
  path: string | null;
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
  if (clear.length === 1 && held === 0 && clear[0]?.id) return { sentences, path: `/photo/${clear[0].id}` };
  if (clear.length > 0) return { sentences, path: "/archive" };
  return { sentences, path: null };
}

export function acceptedUploadDecision(payload: { id?: string; moderation?: string } | null): {
  id: string;
  moderation: UploadDecision;
} | null {
  if (!payload || typeof payload.id !== "string" || payload.id.length === 0) return null;
  return { id: payload.id, moderation: payload.moderation === "clear" ? "clear" : "quarantined" };
}
