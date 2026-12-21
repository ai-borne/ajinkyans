import type { DeletionPreview } from "@ajinkyans/core";
import { copy } from "@/content/copy";

const words = copy.settings.deleteAccount;

/** What the delete sheet lists as going with the account, from the database's preview: the photographs first. */
export function deletionLines(preview: DeletionPreview): string[] {
  return [words.photographs(preview.photographs), words.likes(preview.likes), words.links(preview.links)];
}
