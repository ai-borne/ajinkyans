import { WHATSAPP_SHARE_BASE } from "@/lib/whatsapp-share";

export type ShareDeps = {
  open: (url: string, target: string, features: string) => void;
};

/** Opens WhatsApp with the batch link ready, after the member taps "Tell your batch". Only WhatsApp's own address is ever opened. */
export function openBatchShare(link: string | null | undefined, open: ShareDeps["open"] = (url, target, features) => window.open(url, target, features)): void {
  if (!link || !link.startsWith(WHATSAPP_SHARE_BASE)) return;
  open(link, "_blank", "noopener,noreferrer");
}
