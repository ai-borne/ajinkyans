import { copy } from "@/content/copy";
import { shareLink } from "@/lib/whatsapp-share";

/** How long the "Tell your batch" button stays on screen. */
export const SHARE_TOAST_MS = 30_000;

export type ShareDeps = {
  notify: (message: string, options: { action: { label: string; onClick: () => void }; duration: number }) => void;
  open: (url: string, target: string, features: string) => void;
};

/** After clear photographs are added, offer one button that opens WhatsApp with the batch link ready. */
export function offerBatchShare(
  input: { count: number; rawBatchYear: string | null | undefined; origin: string },
  deps: ShareDeps,
): void {
  const link = shareLink(input);
  if (!link) return;
  deps.notify(copy.share.prompt, {
    action: { label: copy.share.button, onClick: () => deps.open(link, "_blank", "noopener,noreferrer") },
    duration: SHARE_TOAST_MS,
  });
}
