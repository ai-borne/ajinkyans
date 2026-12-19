import { copy } from "@/content/copy";
import { uploadBatchPrefill } from "./upload-batch";

/** WhatsApp's own share address. It opens the app (or WhatsApp Web) with the text ready to send. */
export const WHATSAPP_SHARE_BASE = "https://wa.me/";

/** The batch page for a valid pass-out year, otherwise the home page. Never a photograph address. */
export function batchSharePath(rawBatchYear: string | null | undefined): string {
  const year = uploadBatchPrefill(rawBatchYear?.trim());
  return year == null ? "/" : `/batch/${year}`;
}

export function shareMessage(input: { count: number; batchYear: number | null; url: string }): string {
  return `${copy.share.message(input.count, input.batchYear)}\n${input.url}`;
}

/** Only the origin of a plain web address is kept: no path, query, fragment or sign-in details. */
function plainOrigin(origin: string): string | null {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * The WhatsApp link for "Tell your batch", or null when there is nothing safe to share.
 * The text holds a count, a pass-out year and one members-only page. Photograph ids,
 * signed links, school numbers and captions never go into it.
 */
export function shareLink(input: { count: number; rawBatchYear: string | null | undefined; origin: string }): string | null {
  if (!Number.isInteger(input.count) || input.count < 1) return null;
  const origin = plainOrigin(input.origin);
  if (!origin) return null;
  const path = batchSharePath(input.rawBatchYear);
  const batchYear = uploadBatchPrefill(input.rawBatchYear?.trim());
  const text = shareMessage({ count: input.count, batchYear, url: `${origin}${path}` });
  return `${WHATSAPP_SHARE_BASE}?text=${encodeURIComponent(text)}`;
}

/**
 * The WhatsApp link for the Share sheet's "Tell your batch on WhatsApp", or null when there is nothing safe to share.
 * The text names the batch and links its members-only page. Photograph ids, school numbers and signed links never go in.
 */
export function batchInviteLink(input: { year: number; origin: string }): string | null {
  const year = Number.isInteger(input.year) ? uploadBatchPrefill(String(input.year)) : null;
  const origin = plainOrigin(input.origin);
  if (year == null || !origin) return null;
  const text = `${copy.share.invite(year)}\n${origin}${batchSharePath(String(year))}`;
  return `${WHATSAPP_SHARE_BASE}?text=${encodeURIComponent(text)}`;
}
